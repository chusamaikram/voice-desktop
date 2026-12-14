//! Native microphone capture -> 16-bit mono PCM chunks.
//!
//! cpal streams are not `Send` on every platform, so each capture lives on its
//! own thread that owns the stream until `Capture::stop`.

use cpal::traits::{DeviceTrait, HostTrait, StreamTrait};
use cpal::{FromSample, SizedSample};
use std::sync::mpsc as std_mpsc;
use std::sync::Arc;
use std::thread::JoinHandle;
use tokio::sync::mpsc;

/// ~40 ms per network frame: low latency without per-frame overhead.
const CHUNK_MS: u32 = 40;

/// Receives a 0..1 loudness value per chunk (~25/s) for the waveform UI.
pub type LevelFn = Arc<dyn Fn(f32) + Send + Sync>;

/// Loudness of a chunk mapped to 0..1 for display: RMS in dBFS, with
/// -55 dB (room noise) as 0 and -12 dB (loud speech) as 1.
pub fn level(samples: &[i16]) -> f32 {
    if samples.is_empty() {
        return 0.0;
    }
    let sum: f64 = samples.iter().map(|&s| (s as f64 / 32768.0).powi(2)).sum();
    let rms = (sum / samples.len() as f64).sqrt();
    if rms <= 0.0 {
        return 0.0;
    }
    let db = 20.0 * rms.log10();
    (((db + 55.0) / 43.0) as f32).clamp(0.0, 1.0)
}

/// Picks an integer decimation factor so we send 16 kHz when the device rate
/// allows it (48k -> 16k), avoiding a resampler dependency. Other rates are sent
/// as-is; Deepgram accepts any linear16 sample_rate.
pub fn decimation_factor(device_rate: u32) -> u32 {
    if device_rate > 16_000 && device_rate.is_multiple_of(16_000) {
        device_rate / 16_000
    } else {
        1
    }
}

/// Downmixes interleaved frames to mono and decimates by box-averaging.
pub struct Downsampler {
    channels: usize,
    factor: u32,
    acc: f32,
    n: u32,
}

impl Downsampler {
    pub fn new(channels: u16, factor: u32) -> Self {
        Self {
            channels: channels.max(1) as usize,
            factor: factor.max(1),
            acc: 0.0,
            n: 0,
        }
    }

    pub fn process(&mut self, interleaved: &[f32], out: &mut Vec<i16>) {
        for frame in interleaved.chunks_exact(self.channels) {
            let mono = frame.iter().sum::<f32>() / self.channels as f32;
            self.acc += mono;
            self.n += 1;
            if self.n == self.factor {
                out.push(to_i16(self.acc / self.n as f32));
                self.acc = 0.0;
                self.n = 0;
            }
        }
    }
}

pub fn to_i16(s: f32) -> i16 {
    (s.clamp(-1.0, 1.0) * i16::MAX as f32) as i16
}

/// Buffers samples into fixed-size chunks. Flushes the tail when dropped so the
/// last words are not cut off.
struct Chunker {
    buf: Vec<i16>,
    size: usize,
    tx: mpsc::Sender<Vec<i16>>,
    on_level: LevelFn,
}

impl Chunker {
    fn push(&mut self, samples: &[i16]) {
        self.buf.extend_from_slice(samples);
        while self.buf.len() >= self.size {
            let rest = self.buf.split_off(self.size);
            let chunk = std::mem::replace(&mut self.buf, rest);
            // Bounded queue: if the network is badly stalled we drop rather than grow forever.
            (self.on_level)(level(&chunk));
            let _ = self.tx.try_send(chunk);
        }
    }
}

impl Drop for Chunker {
    fn drop(&mut self) {
        if !self.buf.is_empty() {
            let _ = self.tx.try_send(std::mem::take(&mut self.buf));
        }
    }
}

pub struct Capture {
    stop_tx: std_mpsc::Sender<()>,
    thread: Option<JoinHandle<()>>,
}

impl Capture {
    /// Stops the mic and releases the device. Dropping the stream drops the
    /// audio sender, which tells the network task the audio is complete.
    pub fn stop(mut self) {
        let _ = self.stop_tx.send(());
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

impl Drop for Capture {
    fn drop(&mut self) {
        let _ = self.stop_tx.send(());
    }
}

/// Opens the default input device. Returns the capture handle and the sample
/// rate of the PCM it produces.
pub fn start(tx: mpsc::Sender<Vec<i16>>, on_level: LevelFn) -> Result<(Capture, u32), String> {
    let (init_tx, init_rx) = std_mpsc::channel::<Result<u32, String>>();
    let (stop_tx, stop_rx) = std_mpsc::channel::<()>();

    let thread = std::thread::Builder::new()
        .name("mic-capture".into())
        .spawn(move || match open_stream(tx, on_level) {
            Ok((stream, rate)) => {
                let _ = init_tx.send(Ok(rate));
                let _ = stop_rx.recv();
                drop(stream);
            }
            Err(e) => {
                let _ = init_tx.send(Err(e));
            }
        })
        .map_err(|e| format!("Could not start audio thread: {e}"))?;

    match init_rx.recv() {
        Ok(Ok(rate)) => Ok((
            Capture {
                stop_tx,
                thread: Some(thread),
            },
            rate,
        )),
        Ok(Err(e)) => {
            let _ = thread.join();
            Err(e)
        }
        Err(_) => Err("Audio thread exited unexpectedly".into()),
    }
}

fn open_stream(
    tx: mpsc::Sender<Vec<i16>>,
    on_level: LevelFn,
) -> Result<(cpal::Stream, u32), String> {
    let host = cpal::default_host();
    let device = host.default_input_device().ok_or_else(|| {
        "No microphone found. Plug one in or check Windows Settings > Privacy > Microphone."
            .to_string()
    })?;
    let config = device
        .default_input_config()
        .map_err(|e| mic_error(&e.to_string()))?;

    let device_rate = config.sample_rate();
    let channels = config.channels();
    let factor = decimation_factor(device_rate);
    let out_rate = device_rate / factor;
    let chunker = Chunker {
        buf: Vec::new(),
        size: (out_rate * CHUNK_MS / 1000) as usize,
        tx,
        on_level,
    };
    let ds = Downsampler::new(channels, factor);
    let stream_config: cpal::StreamConfig = config.into();

    let stream = match config.sample_format() {
        cpal::SampleFormat::F32 => build::<f32>(&device, &stream_config, ds, chunker),
        cpal::SampleFormat::I16 => build::<i16>(&device, &stream_config, ds, chunker),
        cpal::SampleFormat::U16 => build::<u16>(&device, &stream_config, ds, chunker),
        cpal::SampleFormat::I32 => build::<i32>(&device, &stream_config, ds, chunker),
        other => return Err(format!("Unsupported microphone sample format: {other:?}")),
    }?;
    stream.play().map_err(|e| mic_error(&e.to_string()))?;
    Ok((stream, out_rate))
}

fn build<T>(
    device: &cpal::Device,
    config: &cpal::StreamConfig,
    mut ds: Downsampler,
    mut chunker: Chunker,
) -> Result<cpal::Stream, String>
where
    T: SizedSample,
    f32: FromSample<T>,
{
    let mut floats: Vec<f32> = Vec::new();
    let mut out: Vec<i16> = Vec::new();
    device
        .build_input_stream(
            *config,
            move |data: &[T], _| {
                floats.clear();
                floats.extend(data.iter().map(|s| s.to_sample::<f32>()));
                out.clear();
                ds.process(&floats, &mut out);
                chunker.push(&out);
            },
            |err| eprintln!("[audio] stream error: {err}"),
            None,
        )
        .map_err(|e| mic_error(&e.to_string()))
}

fn mic_error(detail: &str) -> String {
    format!(
        "Microphone unavailable ({detail}). Check Windows Settings > Privacy & security > Microphone and allow desktop apps."
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decimation_targets_16k_when_divisible() {
        assert_eq!(decimation_factor(48_000), 3);
        assert_eq!(decimation_factor(32_000), 2);
        assert_eq!(decimation_factor(16_000), 1);
        assert_eq!(decimation_factor(44_100), 1);
        assert_eq!(decimation_factor(8_000), 1);
    }

    #[test]
    fn downmixes_stereo_and_decimates() {
        let mut ds = Downsampler::new(2, 3);
        let mut out = Vec::new();
        // 6 stereo frames -> 6 mono samples -> 2 output samples
        let frames = [
            0.5, 0.5, 0.5, 0.5, 0.5, 0.5, -1.0, 0.0, -1.0, 0.0, -1.0, 0.0,
        ];
        ds.process(&frames, &mut out);
        assert_eq!(out, vec![to_i16(0.5), to_i16(-0.5)]);
    }

    #[test]
    fn keeps_remainder_across_calls() {
        let mut ds = Downsampler::new(1, 3);
        let mut out = Vec::new();
        ds.process(&[1.0, 1.0], &mut out);
        assert!(out.is_empty());
        ds.process(&[1.0], &mut out);
        assert_eq!(out, vec![i16::MAX]);
    }

    #[test]
    fn clamps_out_of_range() {
        assert_eq!(to_i16(2.0), i16::MAX);
        assert_eq!(to_i16(-2.0), -i16::MAX);
    }

    #[test]
    fn level_maps_silence_speech_and_clipping() {
        assert_eq!(level(&[]), 0.0);
        assert_eq!(level(&[0; 640]), 0.0);
        // ~-60 dBFS hiss stays at zero
        assert_eq!(level(&[33; 640]), 0.0);
        // ~-20 dBFS speech lands high but below max
        let speech = level(&[3277; 640]);
        assert!(speech > 0.7 && speech < 1.0, "{speech}");
        assert_eq!(level(&[i16::MAX; 640]), 1.0);
    }

    #[test]
    fn chunker_reports_one_level_per_chunk() {
        let (tx, _rx) = mpsc::channel(16);
        let seen = Arc::new(std::sync::Mutex::new(Vec::new()));
        let s2 = seen.clone();
        let mut c = Chunker {
            buf: Vec::new(),
            size: 4,
            tx,
            on_level: Arc::new(move |l| s2.lock().unwrap().push(l)),
        };
        c.push(&[0; 9]);
        assert_eq!(seen.lock().unwrap().len(), 2);
    }

    #[test]
    fn chunker_emits_fixed_chunks_and_flushes_tail_on_drop() {
        let (tx, mut rx) = mpsc::channel(16);
        {
            let mut c = Chunker {
                buf: Vec::new(),
                size: 4,
                tx,
                on_level: Arc::new(|_| {}),
            };
            c.push(&[1, 2, 3]);
            assert!(rx.try_recv().is_err());
            c.push(&[4, 5, 6, 7, 8, 9]);
        }
        assert_eq!(rx.try_recv().unwrap(), vec![1, 2, 3, 4]);
        assert_eq!(rx.try_recv().unwrap(), vec![5, 6, 7, 8]);
        assert_eq!(rx.try_recv().unwrap(), vec![9]);
        assert!(rx.try_recv().is_err());
    }
}
