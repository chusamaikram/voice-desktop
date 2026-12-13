//! Non-secret user preferences, persisted as JSON in the app config dir.
//! The server token is NOT stored here: it comes from VOICE_API_TOKEN.

use serde::{Deserialize, Serialize};
use std::path::Path;

pub const STYLES: [&str; 4] = ["natural", "professional", "casual", "email"];

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mode {
    Instant,
    Enhanced,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Settings {
    pub shortcut: String,
    pub mode: Mode,
    pub style: String,
    pub language: String,
    pub server_url: String,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            shortcut: "CommandOrControl+Shift+Space".into(),
            mode: Mode::Instant,
            style: "natural".into(),
            language: "en".into(),
            server_url: std::env::var("VOICE_SERVER_URL")
                .unwrap_or_else(|_| "http://127.0.0.1:3000".into()),
        }
    }
}

impl Settings {
    pub fn validate(&self) -> Result<(), String> {
        if !STYLES.contains(&self.style.as_str()) {
            return Err("Unknown writing style".into());
        }
        let lang_ok = self.language == "multi"
            || (2..=8).contains(&self.language.len())
                && self
                    .language
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || c == '-');
        if !lang_ok {
            return Err("Invalid language code".into());
        }
        if !(self.server_url.starts_with("http://") || self.server_url.starts_with("https://")) {
            return Err("Server URL must start with http:// or https://".into());
        }
        if self.shortcut.trim().is_empty() {
            return Err("Shortcut is required".into());
        }
        Ok(())
    }

    /// Enhancement style to request, or None in Instant mode.
    pub fn enhance(&self) -> Option<String> {
        match self.mode {
            Mode::Instant => None,
            Mode::Enhanced => Some(self.style.clone()),
        }
    }

    pub fn load(path: &Path) -> Self {
        std::fs::read_to_string(path)
            .ok()
            .and_then(|s| serde_json::from_str::<Settings>(&s).ok())
            .filter(|s| s.validate().is_ok())
            .unwrap_or_default()
    }

    pub fn save(&self, path: &Path) -> Result<(), String> {
        if let Some(dir) = path.parent() {
            std::fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        let json = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        std::fs::write(path, json).map_err(|e| e.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_are_valid_and_instant() {
        let s = Settings::default();
        assert!(s.validate().is_ok());
        assert_eq!(s.enhance(), None);
    }

    #[test]
    fn enhanced_mode_sends_style() {
        let s = Settings {
            mode: Mode::Enhanced,
            style: "email".into(),
            ..Default::default()
        };
        assert_eq!(s.enhance(), Some("email".into()));
    }

    #[test]
    fn rejects_bad_values() {
        let bad_style = Settings {
            style: "shout".into(),
            ..Default::default()
        };
        assert!(bad_style.validate().is_err());
        let bad_lang = Settings {
            language: "en&x=1".into(),
            ..Default::default()
        };
        assert!(bad_lang.validate().is_err());
        let bad_url = Settings {
            server_url: "file:///x".into(),
            ..Default::default()
        };
        assert!(bad_url.validate().is_err());
    }

    #[test]
    fn round_trips_and_falls_back_on_corrupt_file() {
        let dir = std::env::temp_dir().join(format!("voice-settings-test-{}", std::process::id()));
        let path = dir.join("settings.json");
        let s = Settings {
            mode: Mode::Enhanced,
            ..Default::default()
        };
        s.save(&path).unwrap();
        assert_eq!(Settings::load(&path), s);
        std::fs::write(&path, "{not json").unwrap();
        assert_eq!(Settings::load(&path), Settings::default());
        let _ = std::fs::remove_dir_all(dir);
    }
}
