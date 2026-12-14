//! Keeps text going to the app the user was typing in.
//!
//! We remember the foreground window when dictation starts, show the indicator
//! without activating it, and re-focus the remembered window before pasting.
//! Window handles are stored as `isize` so they are `Send`.

/// The window that has keyboard focus right now, unless it belongs to us.
pub fn foreign_foreground_window() -> Option<isize> {
    imp::foreground().filter(|&h| !imp::is_own_window(h))
}

/// The window that has keyboard focus right now.
pub fn foreground() -> Option<isize> {
    imp::foreground()
}

/// True if the window belongs to this process (main window or pill).
pub fn is_own_window(hwnd: isize) -> bool {
    imp::is_own_window(hwnd)
}

/// Brings `target` back to the foreground if something else took it.
/// Returns true if `target` is (now) the foreground window.
pub fn restore(target: isize) -> bool {
    imp::restore(target)
}

/// Shows a window without giving it focus.
pub fn show_no_activate(hwnd: isize) {
    imp::show_no_activate(hwnd)
}

/// Hides a window shown with `show_no_activate`. Needed because Tauri didn't
/// see that show, still thinks the window is hidden, and skips its own hide().
pub fn hide(hwnd: isize) {
    imp::hide(hwnd)
}

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        GetForegroundWindow, GetWindowThreadProcessId, SetForegroundWindow, ShowWindow, SW_HIDE,
        SW_SHOWNOACTIVATE,
    };

    fn hwnd(h: isize) -> *mut c_void {
        h as *mut c_void
    }

    pub fn foreground() -> Option<isize> {
        // SAFETY: no arguments; returns null if no window is focused.
        let h = unsafe { GetForegroundWindow() };
        (!h.is_null()).then_some(h as isize)
    }

    pub fn is_own_window(h: isize) -> bool {
        let mut pid: u32 = 0;
        // SAFETY: pid is a valid out pointer; an invalid hwnd just returns 0.
        unsafe { GetWindowThreadProcessId(hwnd(h), &mut pid) };
        pid == std::process::id()
    }

    pub fn restore(target: isize) -> bool {
        if foreground() == Some(target) {
            return true;
        }
        // SAFETY: a stale hwnd makes this fail harmlessly (returns 0).
        unsafe { SetForegroundWindow(hwnd(target)) };
        std::thread::sleep(std::time::Duration::from_millis(60));
        foreground() == Some(target)
    }

    pub fn show_no_activate(h: isize) {
        // SAFETY: hwnd comes from our own Tauri window.
        unsafe { ShowWindow(hwnd(h), SW_SHOWNOACTIVATE) };
    }

    pub fn hide(h: isize) {
        // SAFETY: hwnd comes from our own Tauri window.
        unsafe { ShowWindow(hwnd(h), SW_HIDE) };
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn foreground() -> Option<isize> {
        None
    }
    pub fn is_own_window(_: isize) -> bool {
        false
    }
    pub fn restore(_: isize) -> bool {
        true
    }
    pub fn show_no_activate(_: isize) {}
    pub fn hide(_: isize) {}
}
