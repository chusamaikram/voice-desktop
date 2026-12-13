//! Streams PCM to our server over one WebSocket per dictation and returns the
//! final (optionally enhanced) text. See apps/server/src/stt/session.ts for the
//! wire protocol.

use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use std::time::Duration;
use tokio::sync::{mpsc, oneshot};
use tokio_tungstenite::tungstenite::client::IntoClientRequest;
use tokio_tungstenite::tungstenite::http::{header::AUTHORIZATION, HeaderValue};
use tokio_tungstenite::tungstenite::Message;

const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
/// After stop: provider finalize + optional LLM.
const FINISH_TIMEOUT: Duration = Duration::from_secs(15);

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartMsg {
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub sample_rate: u32,
    pub language: String,
    pub enhance: Option<String>,
}

#[derive(Deserialize, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum ServerMsg {
    Ready,
    Partial {
        text: String,
        /// Locked text (Deepgram finals): never revised.
        #[serde(default)]
        stable: String,
        /// Latest interim guess: may still change.
        #[serde(default)]
        interim: String,
    },
    Enhancing,
    Final {
        text: String,
        raw: String,
        enhanced: bool,
        warning: Option<String>,
    },
    Error {
        message: String,
    },
}

#[derive(Debug, Clone, Serialize)]
pub struct FinalResult {
    pub text: String,
    pub raw: String,
    pub enhanced: bool,
    pub warning: Option<String>,
}

pub enum Outcome {
    Final(FinalResult),
    Cancelled,
}

pub enum Event {
    Partial {
        text: String,
        stable: String,
        interim: String,
    },
    Enhancing,
}

/// "http://host:3000" -> "ws://host:3000/v1/stt/stream" (https -> wss).
pub fn stream_url(server_url: &str) -> Result<String, String> {
    let base = server_url.trim().trim_end_matches('/');
    let ws = if let Some(rest) = base.strip_prefix("https://") {
        format!("wss://{rest}")
    } else if let Some(rest) = base.strip_prefix("http://") {
        format!("ws://{rest}")
    } else if base.starts_with("ws://") || base.starts_with("wss://") {
        base.to_string()
    } else {
        return Err("Server URL must start with http:// or https://".into());
    };
    Ok(format!("{ws}/v1/stt/stream"))
}

pub fn pcm_bytes(samples: &[i16]) -> Vec<u8> {
    samples.iter().flat_map(|s| s.to_le_bytes()).collect()
}

pub async fn run(
    server_url: &str,
    token: &str,
    start: StartMsg,
    mut audio_rx: mpsc::Receiver<Vec<i16>>,
    mut cancel_rx: oneshot::Receiver<()>,
    on_event: impl Fn(Event),
) -> Result<Outcome, String> {
    let mut req = stream_url(server_url)?
        .into_client_request()
        .map_err(|_| "Invalid server URL".to_string())?;
    let auth = HeaderValue::from_str(&format!("Bearer {token}"))
        .map_err(|_| "Invalid server token".to_string())?;
    req.headers_mut().insert(AUTHORIZATION, auth);

    // Audio keeps buffering in audio_rx while we connect.
    let connect = tokio::time::timeout(CONNECT_TIMEOUT, tokio_tungstenite::connect_async(req));
    let ws = tokio::select! {
        res = connect => match res {
            Ok(Ok((ws, _))) => ws,
            Ok(Err(e)) => return Err(connect_error(&e)),
            Err(_) => return Err("Server didn't respond in time. Check your connection.".into()),
        },
        res = &mut cancel_rx => {
            if res.is_ok() { return Ok(Outcome::Cancelled); }
            return Err("Session aborted".into());
        }
    };
    let (mut write, mut read) = ws.split();

    let start_json = serde_json::to_string(&start).map_err(|e| e.to_string())?;
    write
        .send(Message::Text(start_json.into()))
        .await
        .map_err(send_error)?;

    let mut audio_done = false;
    let mut cancel_live = true;
    let finish_deadline = tokio::time::sleep(Duration::from_secs(u64::MAX / 4));
    tokio::pin!(finish_deadline);

    loop {
        tokio::select! {
            biased;
            res = &mut cancel_rx, if cancel_live => {
                if res.is_ok() {
                    let _ = write.send(Message::Text(r#"{"type":"cancel"}"#.into())).await;
                    let _ = write.close().await;
                    return Ok(Outcome::Cancelled);
                }
                cancel_live = false;
            }
            chunk = audio_rx.recv(), if !audio_done => match chunk {
                Some(samples) => {
                    write.send(Message::Binary(pcm_bytes(&samples).into())).await.map_err(send_error)?;
                }
                None => {
                    // Mic stopped and every buffered chunk is sent.
                    audio_done = true;
                    write.send(Message::Text(r#"{"type":"stop"}"#.into())).await.map_err(send_error)?;
                    finish_deadline.as_mut().reset(tokio::time::Instant::now() + FINISH_TIMEOUT);
                }
            },
            msg = read.next() => match msg {
                Some(Ok(Message::Text(t))) => match serde_json::from_str::<ServerMsg>(&t) {
                    Ok(ServerMsg::Partial {
                        text,
                        stable,
                        interim,
                    }) => on_event(Event::Partial {
                        text,
                        stable,
                        interim,
                    }),
                    Ok(ServerMsg::Enhancing) => on_event(Event::Enhancing),
                    Ok(ServerMsg::Final { text, raw, enhanced, warning }) => {
                        return Ok(Outcome::Final(FinalResult { text, raw, enhanced, warning }));
                    }
                    Ok(ServerMsg::Error { message }) => return Err(message),
                    Ok(ServerMsg::Ready) | Err(_) => {}
                },
                Some(Ok(Message::Close(_))) | None => {
                    return Err("Connection to the server closed unexpectedly.".into());
                }
                Some(Ok(_)) => {}
                Some(Err(_)) => return Err("Connection to the server was lost.".into()),
            },
            _ = &mut finish_deadline => {
                return Err("Timed out waiting for the transcript.".into());
            }
        }
    }
}

fn connect_error(e: &tokio_tungstenite::tungstenite::Error) -> String {
    use tokio_tungstenite::tungstenite::Error as E;
    match e {
        E::Http(resp) => {
            let code = resp
                .body()
                .as_ref()
                .and_then(|b| serde_json::from_slice::<serde_json::Value>(b).ok())
                .and_then(|v| v.get("error")?.as_str().map(str::to_owned));
            http_error_message(resp.status().as_u16(), code.as_deref())
        }
        _ => "Can't reach the voice server. Is it running?".into(),
    }
}

/// User-facing text for a rejected connection (server sends {"error": code}).
fn http_error_message(status: u16, code: Option<&str>) -> String {
    match (status, code) {
        (401, _) => "Your session expired. Open Voice and sign in again.".into(),
        (403, _) => "This account is disabled. Contact support.".into(),
        (429, Some("quota_exceeded")) => {
            "You've used today's dictation minutes. They reset at 00:00 UTC.".into()
        }
        (429, Some("busy")) => "Another dictation is still finishing. Try again.".into(),
        (429, _) => "Too many requests. Wait a moment.".into(),
        _ => format!("Server error (HTTP {status})."),
    }
}

fn send_error(_: tokio_tungstenite::tungstenite::Error) -> String {
    "Connection to the server was lost.".into()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejected_connections_get_clear_messages() {
        assert!(http_error_message(401, Some("unauthorized")).contains("sign in"));
        assert!(http_error_message(403, None).contains("disabled"));
        assert!(http_error_message(429, Some("quota_exceeded")).contains("minutes"));
        assert!(http_error_message(429, Some("busy")).contains("finishing"));
        assert!(http_error_message(429, None).contains("Too many"));
        assert_eq!(http_error_message(502, None), "Server error (HTTP 502).");
    }

    #[test]
    fn builds_stream_urls() {
        assert_eq!(
            stream_url("http://127.0.0.1:3000").unwrap(),
            "ws://127.0.0.1:3000/v1/stt/stream"
        );
        assert_eq!(
            stream_url("https://api.example.com/").unwrap(),
            "wss://api.example.com/v1/stt/stream"
        );
        assert!(stream_url("ftp://x").is_err());
    }

    #[test]
    fn encodes_pcm_little_endian() {
        assert_eq!(pcm_bytes(&[1, -2]), vec![1, 0, 0xFE, 0xFF]);
    }

    #[test]
    fn serializes_start_message() {
        let s = StartMsg {
            kind: "start",
            sample_rate: 16000,
            language: "en".into(),
            enhance: None,
        };
        assert_eq!(
            serde_json::to_string(&s).unwrap(),
            r#"{"type":"start","sampleRate":16000,"language":"en","enhance":null}"#
        );
    }

    #[test]
    fn parses_server_messages() {
        let m: ServerMsg = serde_json::from_str(
            r#"{"type":"partial","text":"Hi. how","stable":"Hi.","interim":"how"}"#,
        )
        .unwrap();
        assert_eq!(
            m,
            ServerMsg::Partial {
                text: "Hi. how".into(),
                stable: "Hi.".into(),
                interim: "how".into()
            }
        );
        // older servers without the fields still parse
        let m: ServerMsg = serde_json::from_str(r#"{"type":"partial","text":"hi"}"#).unwrap();
        assert!(matches!(m, ServerMsg::Partial { stable, .. } if stable.is_empty()));
        let m: ServerMsg =
            serde_json::from_str(r#"{"type":"final","text":"Hi.","raw":"hi","enhanced":true}"#)
                .unwrap();
        assert_eq!(
            m,
            ServerMsg::Final {
                text: "Hi.".into(),
                raw: "hi".into(),
                enhanced: true,
                warning: None
            }
        );
        let m: ServerMsg =
            serde_json::from_str(r#"{"type":"error","code":"x","message":"nope"}"#).unwrap();
        assert_eq!(
            m,
            ServerMsg::Error {
                message: "nope".into()
            }
        );
    }
}
