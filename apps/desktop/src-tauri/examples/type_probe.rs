//! Manual check that live typing lands in a real Windows text box.
//! Run via scripts/type-probe.ps1, which opens a throwaway text box and passes
//! its window handle here. Replays a realistic Deepgram sequence, including a
//! revision that needs Backspace, then the final text.
//!
//! Safety: the typer only types while that window is in front.

use std::sync::atomic::AtomicBool;
use std::sync::Arc;
use std::time::Duration;
use voice_desktop_lib::typer;

fn main() {
    let target: isize = std::env::args()
        .nth(1)
        .and_then(|s| s.parse().ok())
        .expect("usage: type_probe <hwnd>");
    let t = typer::spawn(target, Arc::new(AtomicBool::new(false)));
    let step = || std::thread::sleep(Duration::from_millis(150));

    // (stable, interim) as the server sends them
    t.update("".into(), "Hello there how".into()); // types "Hello there"
    step();
    t.update("".into(), "Hello there how are yo".into()); // + " how are"
    step();
    // Deepgram locks the phrase with punctuation: needs a small correction
    t.update("Hello there, how are you?".into(), "".into());
    step();
    t.update("Hello there, how are you?".into(), "I am fi".into()); // + " I am"
    step();

    let expected = "Hello there, how are you? I am fine.";
    match t.finish(expected.into()) {
        Ok(true) => {
            println!("FINISH=typed");
        }
        Ok(false) => {
            println!("FINISH=paused (target window was not in front)");
            std::process::exit(2);
        }
        Err(e) => {
            println!("FINISH=error {e}");
            std::process::exit(1);
        }
    }
}
