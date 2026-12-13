//! Non-secret user preferences, persisted as JSON in the app config dir.
//! No secrets here: the sign-in session lives in Windows Credential Manager
//! (secure_store.rs); VOICE_API_TOKEN is a dev-only fallback.

use serde::{Deserialize, Serialize};
use std::path::Path;

pub const STYLES: [&str; 4] = ["natural", "professional", "casual", "email"];

const LOCAL_SERVER: &str = "http://127.0.0.1:3000";

/// The Voice server. Fixed at build time (`VOICE_SERVER_URL` when compiling a
/// release); users can't change it. Debug builds may override it at runtime.
pub fn server_url() -> String {
    pick_server_url(
        option_env!("VOICE_SERVER_URL"),
        std::env::var("VOICE_SERVER_URL").ok().as_deref(),
        cfg!(debug_assertions),
    )
}

fn pick_server_url(baked: Option<&str>, runtime: Option<&str>, debug: bool) -> String {
    let runtime = runtime.filter(|_| debug);
    runtime
        .or(baked)
        .map(str::trim)
        .filter(|u| u.starts_with("http://") || u.starts_with("https://"))
        .unwrap_or(LOCAL_SERVER)
        .to_string()
}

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
    /// True once the user picked their own mode/style/language. Until then the
    /// app applies the admin's defaults for new users.
    pub customized: bool,
    /// Where the user dragged the recording pill (physical px). None = default.
    pub indicator_position: Option<[i32; 2]>,
}

/// A monitor rectangle in physical pixels: x, y, width, height.
pub type Rect = (i32, i32, u32, u32);

/// True if enough of a window at `pos` with `size` is on some monitor to be
/// seen and grabbed (guards against a saved spot on an unplugged screen).
pub fn position_visible(pos: [i32; 2], size: (u32, u32), monitors: &[Rect]) -> bool {
    const MIN_VISIBLE: i32 = 40;
    let (w, h) = (size.0 as i32, size.1 as i32);
    monitors.iter().any(|&(mx, my, mw, mh)| {
        let overlap_w = (pos[0] + w).min(mx + mw as i32) - pos[0].max(mx);
        let overlap_h = (pos[1] + h).min(my + mh as i32) - pos[1].max(my);
        overlap_w >= MIN_VISIBLE && overlap_h >= MIN_VISIBLE.min(h)
    })
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            shortcut: "CommandOrControl+Shift+Space".into(),
            mode: Mode::Instant,
            style: "natural".into(),
            language: "en".into(),
            customized: false,
            indicator_position: None,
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
    fn saved_pill_position_must_be_on_a_monitor() {
        let screens = [(0, 0, 1920, 1080), (1920, 0, 2560, 1440)];
        let pill = (280, 52);
        assert!(position_visible([800, 900], pill, &screens));
        assert!(position_visible([3000, 100], pill, &screens)); // second screen
        assert!(position_visible([1900, 500], pill, &screens)); // straddles both
        assert!(!position_visible([-5000, 0], pill, &screens)); // unplugged screen
        assert!(!position_visible([1900, 1070], pill, &screens[..1])); // barely visible corner
    }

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
    }

    #[test]
    fn old_settings_with_server_url_still_load() {
        let old = r#"{"shortcut":"Alt+Space","mode":"enhanced","style":"email",
            "language":"ur","serverUrl":"http://evil.example"}"#;
        let s: Settings = serde_json::from_str(old).unwrap();
        assert_eq!(s.shortcut, "Alt+Space");
        assert_eq!(s.language, "ur");
        assert!(!s.customized);
        assert!(!serde_json::to_string(&s).unwrap().contains("serverUrl"));
    }

    #[test]
    fn server_url_is_baked_in_and_only_debug_can_override() {
        let prod = Some("https://api.example.com");
        assert_eq!(
            pick_server_url(prod, None, false),
            "https://api.example.com"
        );
        assert_eq!(
            pick_server_url(prod, Some("http://127.0.0.1:4000"), false),
            "https://api.example.com"
        );
        assert_eq!(
            pick_server_url(prod, Some("http://127.0.0.1:4000"), true),
            "http://127.0.0.1:4000"
        );
        assert_eq!(pick_server_url(None, None, false), LOCAL_SERVER);
        assert_eq!(
            pick_server_url(Some("file:///x"), None, false),
            LOCAL_SERVER
        );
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
