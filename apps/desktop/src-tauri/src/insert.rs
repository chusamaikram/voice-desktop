//! Types text straight into the focused app with Unicode keystrokes.
//! No clipboard: the user's clipboard and clipboard history are never touched.

use enigo::{Direction, Enigo, Key, Keyboard, Settings};

pub struct Keys {
    enigo: Enigo,
}

impl Keys {
    pub fn new() -> Result<Self, String> {
        let mut enigo = Enigo::new(&Settings::default())
            .map_err(|e| format!("Keyboard input unavailable: {e}"))?;
        // The shortcut's modifiers may still be held; with Ctrl/Shift/Alt down,
        // typed characters would turn into shortcuts in the target app.
        for k in [Key::Control, Key::Shift, Key::Alt] {
            let _ = enigo.key(k, Direction::Release);
        }
        Ok(Self { enigo })
    }

    pub fn backspace(&mut self, n: usize) -> Result<(), String> {
        for _ in 0..n {
            self.enigo
                .key(Key::Backspace, Direction::Click)
                .map_err(|e| format!("Typing failed: {e}"))?;
        }
        Ok(())
    }

    /// Newlines are sent as Enter so they work in every editor.
    pub fn type_text(&mut self, text: &str) -> Result<(), String> {
        for (i, line) in split_lines(text).into_iter().enumerate() {
            if i > 0 {
                self.enigo
                    .key(Key::Return, Direction::Click)
                    .map_err(|e| format!("Typing failed: {e}"))?;
            }
            if !line.is_empty() {
                self.enigo
                    .text(line)
                    .map_err(|e| format!("Typing failed: {e}"))?;
            }
        }
        Ok(())
    }
}

/// Splits on \n, dropping \r, keeping empty lines (blank paragraphs).
pub fn split_lines(text: &str) -> Vec<&str> {
    text.split('\n').map(|l| l.trim_end_matches('\r')).collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn splits_lines_for_enter_keys() {
        assert_eq!(split_lines("one"), vec!["one"]);
        assert_eq!(split_lines("Hi,\r\n\r\nBody"), vec!["Hi,", "", "Body"]);
        assert_eq!(split_lines(""), vec![""]);
    }
}
