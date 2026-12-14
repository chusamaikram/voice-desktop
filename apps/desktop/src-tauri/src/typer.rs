//! Live typing into the focused app, word by word, as speech is recognised.
//!
//! Deepgram sends locked text ("stable", never revised) and an interim guess
//! that can still change. We type the locked text plus the interim words
//! except the last one (it may be half a word). If a later result revises a
//! word we already typed, we fix it with Backspace, but only ever within
//! text we typed ourselves this session, and only when the locked text moves
//! or at the end, so the screen doesn't flicker.
//!
//! Safety: every keystroke batch first checks that the window the user
//! started in is still in front. If they switched apps, typing pauses for the
//! rest of the session and the remainder is kept for Copy.

use crate::focus;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc};

#[derive(Debug, PartialEq, Eq)]
pub struct Edit {
    pub backspaces: usize,
    pub insert: String,
}

/// What should be on screen: locked text + interim words except the last.
pub fn desired_text(stable: &str, interim: &str) -> String {
    let words: Vec<&str> = interim.split_whitespace().collect();
    let keep = words.len().saturating_sub(1);
    let mut s = stable.trim().to_string();
    if keep > 0 {
        if !s.is_empty() {
            s.push(' ');
        }
        s.push_str(&words[..keep].join(" "));
    }
    s
}

/// Byte length of the longest common prefix, on a char boundary.
fn common_prefix(a: &str, b: &str) -> usize {
    a.char_indices()
        .zip(b.chars())
        .find(|((_, ca), cb)| ca != cb)
        .map(|((i, _), _)| i)
        .unwrap_or_else(|| a.len().min(b.len()))
}

/// Tracks exactly what we have typed into the target this session.
#[derive(Default)]
pub struct LiveTyper {
    typed: String,
}

impl LiveTyper {
    /// Keystrokes needed to turn what we typed into `desired`.
    /// Without `allow_corrections`, only pure appends are returned.
    pub fn plan(&self, desired: &str, allow_corrections: bool) -> Option<Edit> {
        let common = common_prefix(&self.typed, desired);
        let backspaces = self.typed[common..].chars().count();
        if backspaces > 0 && !allow_corrections {
            return None;
        }
        let insert = desired[common..].to_string();
        if backspaces == 0 && insert.is_empty() {
            return None;
        }
        Some(Edit { backspaces, insert })
    }

    pub fn applied(&mut self, desired: &str) {
        self.typed = desired.to_string();
    }
}

// ---------- worker thread ----------

enum Cmd {
    Update {
        stable: String,
        interim: String,
    },
    Finish {
        text: String,
        reply: mpsc::Sender<Result<bool, String>>,
    },
}

/// Handle to the per-dictation typing thread. Keystrokes are applied in order.
pub struct Handle {
    tx: mpsc::Sender<Cmd>,
}

impl Handle {
    pub fn update(&self, stable: String, interim: String) {
        let _ = self.tx.send(Cmd::Update { stable, interim });
    }

    /// Types whatever is left of `text`. Ok(true) if it was fully typed,
    /// Ok(false) if typing was paused because the user switched windows.
    pub fn finish(self, text: String) -> Result<bool, String> {
        let (reply, rx) = mpsc::channel();
        self.tx
            .send(Cmd::Finish { text, reply })
            .map_err(|_| "Typing stopped unexpectedly".to_string())?;
        rx.recv()
            .unwrap_or_else(|_| Err("Typing stopped unexpectedly".into()))
    }
}

/// Starts a typing thread bound to `target` (a foreign window handle).
/// While `key_held` is true (push-to-talk), typing is deferred: injecting
/// characters with the shortcut physically held would trigger app shortcuts.
pub fn spawn(target: isize, key_held: Arc<AtomicBool>) -> Handle {
    let (tx, rx) = mpsc::channel::<Cmd>();
    std::thread::Builder::new()
        .name("live-typer".into())
        .spawn(move || run(target, rx, key_held))
        .expect("spawn typing thread");
    Handle { tx }
}

fn run(target: isize, rx: mpsc::Receiver<Cmd>, key_held: Arc<AtomicBool>) {
    let mut typer = LiveTyper::default();
    let mut keys: Option<crate::insert::Keys> = None;
    let mut paused = false;
    let mut last_stable = String::new();

    while let Ok(cmd) = rx.recv() {
        match cmd {
            Cmd::Update { stable, interim } => {
                if paused || key_held.load(Ordering::SeqCst) {
                    continue;
                }
                let desired = desired_text(&stable, &interim);
                let allow = stable != last_stable;
                if let Some(edit) = typer.plan(&desired, allow) {
                    match apply(target, &mut keys, &edit) {
                        Ok(true) => {
                            typer.applied(&desired);
                            last_stable = stable;
                        }
                        Ok(false) => paused = true,
                        Err(e) => {
                            eprintln!("[typer] {e}");
                            paused = true;
                        }
                    }
                }
            }
            Cmd::Finish { text, reply } => {
                // Finish follows the key release; give it a moment to land.
                for _ in 0..50 {
                    if !key_held.load(Ordering::SeqCst) {
                        break;
                    }
                    std::thread::sleep(std::time::Duration::from_millis(20));
                }
                let res = if paused {
                    Ok(false)
                } else {
                    match typer.plan(text.trim(), true) {
                        None => Ok(true),
                        Some(edit) => apply(target, &mut keys, &edit).inspect(|&ok| {
                            if ok {
                                typer.applied(text.trim());
                            }
                        }),
                    }
                };
                let _ = reply.send(res);
                return;
            }
        }
    }
}

/// Applies one edit if the target window is in front. Ok(false) = user
/// switched to another app, so we must not type.
fn apply(
    target: isize,
    keys: &mut Option<crate::insert::Keys>,
    edit: &Edit,
) -> Result<bool, String> {
    match focus::foreground() {
        Some(fg) if fg == target => {}
        // Our own pill/window grabbed focus: hand it back.
        Some(fg) if focus::is_own_window(fg) => {
            if !focus::restore(target) {
                return Ok(false);
            }
        }
        _ => return Ok(false),
    }
    if keys.is_none() {
        *keys = Some(crate::insert::Keys::new()?);
    }
    let k = keys.as_mut().expect("initialised above");
    k.backspace(edit.backspaces)?;
    k.type_text(&edit.insert)?;
    Ok(true)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn desired_holds_back_the_last_interim_word() {
        assert_eq!(desired_text("", "hello"), "");
        assert_eq!(desired_text("", "hello there"), "hello");
        assert_eq!(desired_text("Hi.", "how are yo"), "Hi. how are");
        assert_eq!(desired_text("Hi.", ""), "Hi.");
        assert_eq!(desired_text("", ""), "");
    }

    fn edit(b: usize, s: &str) -> Option<Edit> {
        Some(Edit {
            backspaces: b,
            insert: s.into(),
        })
    }

    #[test]
    fn appends_word_by_word() {
        let mut t = LiveTyper::default();
        assert_eq!(t.plan("hello", false), edit(0, "hello"));
        t.applied("hello");
        assert_eq!(t.plan("hello there", false), edit(0, " there"));
        t.applied("hello there");
        assert_eq!(t.plan("hello there", false), None);
    }

    #[test]
    fn punctuation_from_final_is_appended_not_retyped() {
        let mut t = LiveTyper::default();
        t.applied("how are you");
        assert_eq!(t.plan("how are you?", true), edit(0, "?"));
    }

    #[test]
    fn revisions_wait_for_locked_text_then_fix_minimal_suffix() {
        let mut t = LiveTyper::default();
        t.applied("I sea");
        // interim revised an already typed word: hold off
        assert_eq!(t.plan("I see you", false), None);
        // locked text arrived: correct only what differs
        assert_eq!(t.plan("I see you", true), edit(1, "e you"));
        // pure appends never need permission
        t.applied("send the rep");
        assert_eq!(t.plan("send the report", false), edit(0, "ort"));
        assert_eq!(t.plan("send a report", true), edit(7, "a report"));
    }

    #[test]
    fn never_deletes_more_than_we_typed() {
        let mut t = LiveTyper::default();
        t.applied("abc");
        let e = t.plan("xyz totally different", true).unwrap();
        assert_eq!(e.backspaces, 3);
        assert_eq!(e.insert, "xyz totally different");
    }

    #[test]
    fn counts_chars_not_bytes() {
        let mut t = LiveTyper::default();
        t.applied("café ok");
        assert_eq!(t.plan("café", true), edit(3, ""));
        t.applied("naïve");
        assert_eq!(t.plan("naive", true), edit(3, "ive"));
    }
}
