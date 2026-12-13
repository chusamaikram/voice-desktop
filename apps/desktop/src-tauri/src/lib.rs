mod audio;
pub mod focus;
pub mod insert;
pub mod secure_store;
mod settings;
mod state;
mod stream;
pub mod typer;

use serde::Serialize;
use settings::Settings;
use state::{can_transition, Phase};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::TrayIconBuilder;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tokio::sync::{mpsc, oneshot};

/// A press held at least this long is push-to-talk: releasing it stops.
const HOLD_THRESHOLD: Duration = Duration::from_millis(450);
/// How long success/cancel stays on the pill before it hides itself.
const RESULT_LINGER: Duration = Duration::from_millis(1600);
/// Errors stay longer so there is time to read them.
const ERROR_LINGER: Duration = Duration::from_millis(4000);
/// ~40 s of 40 ms chunks buffered while connecting; beyond that we drop.
const AUDIO_QUEUE: usize = 1000;

#[derive(Default)]
struct Active {
    capture: Option<audio::Capture>,
    cancel_tx: Option<oneshot::Sender<()>>,
    /// Live typing into the target app (Instant mode only).
    typer: Option<typer::Handle>,
}

struct AppState {
    phase: Mutex<Phase>,
    settings: Mutex<Settings>,
    settings_path: PathBuf,
    /// Supabase access token from the signed-in UI (refreshed by supabase-js).
    auth_token: Mutex<Option<String>>,
    /// Development only: VOICE_API_TOKEN, used when nobody is signed in.
    dev_token: Option<String>,
    active: Mutex<Active>,
    /// When the current shortcut press began, while the key is held.
    pressed_at: Mutex<Option<Instant>>,
    last_result: Mutex<Option<ResultPayload>>,
    /// Window that had focus when dictation started; text is typed there.
    target_window: Mutex<Option<isize>>,
    /// Shortcut physically held (push-to-talk). Typing waits while true.
    key_held: Arc<AtomicBool>,
    /// Bumped on every pill move; only the last move in a burst is saved.
    move_gen: AtomicU64,
}

#[derive(Clone, Serialize)]
struct PhasePayload {
    phase: Phase,
    message: Option<String>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct ResultPayload {
    text: String,
    raw: String,
    enhanced: bool,
    warning: Option<String>,
    inserted: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Snapshot {
    phase: Phase,
    settings: Settings,
    token_configured: bool,
    last_result: Option<ResultPayload>,
    /// Read-only: where account/config requests go.
    server_url: String,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

/// Signed-in user's token, else the dev token, else nothing.
fn current_token(st: &AppState) -> Option<String> {
    lock(&st.auth_token)
        .clone()
        .or_else(|| st.dev_token.clone())
}

/// Access tokens are JWTs: compact, no whitespace, a few KB at most.
fn valid_access_token(t: &str) -> bool {
    !t.is_empty() && t.len() <= 8192 && t.bytes().all(|b| b.is_ascii_graphic())
}

/// Moves to `to` if allowed, emits it, and shows/hides the indicator.
fn set_phase(app: &AppHandle, to: Phase, message: Option<String>) -> bool {
    let st = app.state::<AppState>();
    {
        let mut phase = lock(&st.phase);
        if *phase == to || !can_transition(*phase, to) {
            return false;
        }
        *phase = to;
    }
    let _ = app.emit("dictation://phase", PhasePayload { phase: to, message });
    if let Some(ind) = app.get_webview_window("indicator") {
        if to == Phase::Idle {
            hide_indicator(&ind);
        } else if to == Phase::Connecting {
            show_indicator(&ind);
        }
    }
    if to.is_terminal() {
        let app = app.clone();
        tauri::async_runtime::spawn(async move {
            let linger = if to == Phase::Error {
                ERROR_LINGER
            } else {
                RESULT_LINGER
            };
            tokio::time::sleep(linger).await;
            if *lock(&app.state::<AppState>().phase) == to {
                set_phase(&app, Phase::Idle, None);
            }
        });
    }
    true
}

/// Shows the recording pill without taking focus from the user's app.
fn show_indicator(ind: &tauri::WebviewWindow) {
    #[cfg(windows)]
    if let Ok(h) = ind.hwnd() {
        focus::show_no_activate(h.0 as isize);
        return;
    }
    let _ = ind.show();
}

fn hide_indicator(ind: &tauri::WebviewWindow) {
    #[cfg(windows)]
    if let Ok(h) = ind.hwnd() {
        focus::hide(h.0 as isize);
        return;
    }
    let _ = ind.hide();
}

fn current_phase(app: &AppHandle) -> Phase {
    *lock(&app.state::<AppState>().phase)
}

fn start_dictation(app: &AppHandle) {
    let st = app.state::<AppState>();
    // Before any of our UI appears: remember where the text should go.
    *lock(&st.target_window) = focus::foreign_foreground_window();
    let Some(token) = current_token(&st) else {
        set_phase(app, Phase::Connecting, None);
        set_phase(app, Phase::Error, Some("Sign in to Voice first.".into()));
        show_main(app);
        return;
    };
    if !set_phase(app, Phase::Connecting, None) {
        return;
    }
    let settings = lock(&st.settings).clone();

    let (audio_tx, audio_rx) = mpsc::channel(AUDIO_QUEUE);
    let level_app = app.clone();
    let on_level: audio::LevelFn = Arc::new(move |l| {
        let _ = level_app.emit_to("indicator", "dictation://level", l);
    });
    let (capture, sample_rate) = match audio::start(audio_tx, on_level) {
        Ok(v) => v,
        Err(e) => {
            set_phase(app, Phase::Error, Some(e));
            return;
        }
    };
    let (cancel_tx, cancel_rx) = oneshot::channel();
    // Instant mode types words into the target app as they are recognised.
    // Enhanced mode must wait for the LLM, so it types once at the end.
    let target = *lock(&st.target_window);
    let live = match (settings.enhance(), target) {
        (None, Some(t)) => Some(typer::spawn(t, st.key_held.clone())),
        _ => None,
    };
    *lock(&st.active) = Active {
        capture: Some(capture),
        cancel_tx: Some(cancel_tx),
        typer: live,
    };
    set_phase(app, Phase::Recording, None);

    let start = stream::StartMsg {
        kind: "start",
        sample_rate,
        language: settings.language.clone(),
        enhance: settings.enhance(),
    };
    let app = app.clone();
    let server_url = settings::server_url();
    tauri::async_runtime::spawn(async move {
        let ev_app = app.clone();
        let result = stream::run(
            &server_url,
            &token,
            start,
            audio_rx,
            cancel_rx,
            move |ev| match ev {
                stream::Event::Partial {
                    text,
                    stable,
                    interim,
                } => {
                    let _ = ev_app.emit("dictation://partial", text);
                    if let Some(t) = &lock(&ev_app.state::<AppState>().active).typer {
                        t.update(stable, interim);
                    }
                }
                stream::Event::Enhancing => {
                    set_phase(&ev_app, Phase::Enhancing, None);
                }
            },
        )
        .await;
        // Always release the mic, whatever happened.
        stop_capture(&app);
        let live = lock(&app.state::<AppState>().active).typer.take();
        *lock(&app.state::<AppState>().active) = Active::default();
        finish(&app, result, live).await;
    });
}

async fn finish(
    app: &AppHandle,
    result: Result<stream::Outcome, String>,
    live: Option<typer::Handle>,
) {
    match result {
        Ok(stream::Outcome::Cancelled) => {
            set_phase(app, Phase::Cancelled, None);
        }
        Err(message) => {
            set_phase(app, Phase::Error, Some(message));
        }
        Ok(stream::Outcome::Final(r)) => {
            if r.text.trim().is_empty() {
                // Covers Recording/Connecting (server finished on its own) too.
                set_phase(app, Phase::Finalizing, None);
                set_phase(app, Phase::Idle, Some("No speech detected".into()));
                return;
            }
            set_phase(app, Phase::Finalizing, None);
            let target = *lock(&app.state::<AppState>().target_window);
            let Some(target) = target else {
                // Started from the Voice window itself: nowhere to type.
                deliver(app, r, false);
                set_phase(app, Phase::Inserting, None);
                set_phase(
                    app,
                    Phase::Success,
                    Some("Done. Use the shortcut in another app to type there.".into()),
                );
                return;
            };
            set_phase(app, Phase::Inserting, None);
            let text = r.text.clone();
            let key_held = app.state::<AppState>().key_held.clone();
            // Live typer types only what is left; otherwise type it all now.
            let typer = live.unwrap_or_else(|| typer::spawn(target, key_held));
            let typed = tauri::async_runtime::spawn_blocking(move || typer.finish(text))
                .await
                .unwrap_or_else(|_| Err("Typing task failed".into()));
            let warning = r.warning.clone();
            deliver(app, r, matches!(typed, Ok(true)));
            match typed {
                Ok(true) => {
                    set_phase(app, Phase::Success, warning);
                }
                Ok(false) => {
                    // User switched apps mid-dictation: we stopped typing on purpose.
                    set_phase(
                        app,
                        Phase::Error,
                        Some(
                            "You switched windows, so typing paused. Copy the rest from Voice."
                                .into(),
                        ),
                    );
                }
                Err(e) => {
                    set_phase(
                        app,
                        Phase::Error,
                        Some(format!("{e}. Copy it from the Voice window.")),
                    );
                    show_main(app);
                }
            }
        }
    }
}

/// Hands the result to the UI (history + Copy) so text is never lost.
fn deliver(app: &AppHandle, r: stream::FinalResult, inserted: bool) {
    let payload = ResultPayload {
        text: r.text,
        raw: r.raw,
        enhanced: r.enhanced,
        warning: r.warning,
        inserted,
    };
    *lock(&app.state::<AppState>().last_result) = Some(payload.clone());
    let _ = app.emit("dictation://result", payload);
}

fn stop_capture(app: &AppHandle) {
    let capture = lock(&app.state::<AppState>().active).capture.take();
    if let Some(c) = capture {
        c.stop();
    }
}

fn stop_dictation(app: &AppHandle) {
    if current_phase(app).is_capturing() {
        set_phase(app, Phase::Finalizing, None);
        // Closing the mic ends the audio channel; the stream task then sends "stop".
        stop_capture(app);
    }
}

fn cancel_dictation_inner(app: &AppHandle) {
    let st = app.state::<AppState>();
    stop_capture(app);
    let cancel = lock(&st.active).cancel_tx.take();
    if let Some(tx) = cancel {
        let _ = tx.send(());
    }
}

fn on_shortcut(app: &AppHandle, state: ShortcutState) {
    let st = app.state::<AppState>();
    match state {
        ShortcutState::Pressed => {
            st.key_held.store(true, Ordering::SeqCst);
            {
                let mut pressed = lock(&st.pressed_at);
                if pressed.is_some() {
                    return; // key auto-repeat while held
                }
                *pressed = Some(Instant::now());
            }
            let phase = current_phase(app);
            if phase.is_capturing() {
                stop_dictation(app);
                *lock(&st.pressed_at) = None;
            } else if phase.can_start() {
                start_dictation(app);
            }
        }
        ShortcutState::Released => {
            st.key_held.store(false, Ordering::SeqCst);
            let pressed = lock(&st.pressed_at).take();
            if let Some(t) = pressed {
                if t.elapsed() >= HOLD_THRESHOLD {
                    stop_dictation(app);
                }
            }
        }
    }
}

fn register_shortcut(app: &AppHandle, accel: &str) -> Result<(), String> {
    let shortcut: Shortcut = accel
        .parse()
        .map_err(|_| format!("Invalid shortcut: {accel}"))?;
    let gs = app.global_shortcut();
    gs.unregister_all().map_err(|e| e.to_string())?;
    gs.on_shortcut(shortcut, |app, _sc, event| on_shortcut(app, event.state))
        .map_err(|_| format!("Couldn't register {accel}. Another app may be using it."))
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

// ---------- commands ----------

#[tauri::command]
fn get_snapshot(state: tauri::State<'_, AppState>) -> Snapshot {
    Snapshot {
        phase: *lock(&state.phase),
        settings: lock(&state.settings).clone(),
        token_configured: current_token(&state).is_some(),
        last_result: lock(&state.last_result).clone(),
        server_url: settings::server_url(),
    }
}

#[tauri::command]
fn toggle_dictation(app: AppHandle) {
    let phase = current_phase(&app);
    if phase.is_capturing() {
        stop_dictation(&app);
    } else if phase.can_start() {
        start_dictation(&app);
    }
}

#[tauri::command]
fn cancel_dictation(app: AppHandle) {
    cancel_dictation_inner(&app);
}

/// The pill's close button: hides only the pill. The next shortcut press
/// shows it again. Never stops a running dictation.
#[tauri::command]
fn dismiss_indicator(app: AppHandle) {
    if current_phase(&app).is_capturing() {
        return;
    }
    if let Some(ind) = app.get_webview_window("indicator") {
        hide_indicator(&ind);
    }
}

#[tauri::command]
fn save_settings(app: AppHandle, settings: Settings) -> Result<Settings, String> {
    settings.validate()?;
    let st = app.state::<AppState>();
    let old = lock(&st.settings).clone();
    // The pill position is owned by Rust (drag events), never by the UI form.
    let settings = Settings {
        indicator_position: old.indicator_position,
        ..settings
    };
    // Always (re)register: the shortcut may be paused while the UI records keys.
    if let Err(e) = register_shortcut(&app, &settings.shortcut) {
        let _ = register_shortcut(&app, &old.shortcut);
        return Err(e);
    }
    settings.save(&st.settings_path)?;
    *lock(&st.settings) = settings.clone();
    Ok(settings)
}

/// While the UI is recording a new shortcut, the current one must not start
/// dictation. Resume (or save_settings) re-registers it.
#[tauri::command]
fn pause_shortcut(app: AppHandle) -> Result<(), String> {
    app.global_shortcut()
        .unregister_all()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn resume_shortcut(app: AppHandle) -> Result<(), String> {
    let accel = lock(&app.state::<AppState>().settings).shortcut.clone();
    register_shortcut(&app, &accel)
}

/// The UI calls this whenever the Supabase session changes (sign in,
/// refresh, sign out). The token only lives in memory here.
#[tauri::command]
fn set_access_token(
    state: tauri::State<'_, AppState>,
    token: Option<String>,
) -> Result<(), String> {
    if let Some(t) = &token {
        if !valid_access_token(t) {
            return Err("Invalid token".into());
        }
    }
    *lock(&state.auth_token) = token;
    Ok(())
}

// Session storage for supabase-js, backed by Windows Credential Manager.
#[tauri::command]
fn secure_get(key: String) -> Result<Option<String>, String> {
    secure_store::get(&secure_store::KeyringStore, &key)
}

#[tauri::command]
fn secure_set(key: String, value: String) -> Result<(), String> {
    secure_store::set(&secure_store::KeyringStore, &key, &value)
}

#[tauri::command]
fn secure_remove(key: String) -> Result<(), String> {
    secure_store::remove(&secure_store::KeyringStore, &key)
}

// ---------- setup ----------

/// Remembers where the user dragged the pill; saves after the drag settles.
fn remember_indicator_position(app: &AppHandle, pos: PhysicalPosition<i32>) {
    let st = app.state::<AppState>();
    lock(&st.settings).indicator_position = Some([pos.x, pos.y]);
    let gen = st.move_gen.fetch_add(1, Ordering::SeqCst) + 1;
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(600)).await;
        let st = app.state::<AppState>();
        if st.move_gen.load(Ordering::SeqCst) == gen {
            let settings = lock(&st.settings).clone();
            if let Err(e) = settings.save(&st.settings_path) {
                eprintln!("[settings] couldn't save pill position: {e}");
            }
        }
    });
}

fn create_indicator(app: &AppHandle) -> tauri::Result<()> {
    let (w, h) = (280.0, 52.0);
    let win = WebviewWindowBuilder::new(
        app,
        "indicator",
        WebviewUrl::App("index.html#indicator".into()),
    )
    .title("Voice recording")
    .inner_size(w, h)
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .resizable(false)
    .maximizable(false)
    .minimizable(false)
    .focused(false)
    .focusable(false)
    .visible(false)
    .build()?;
    // Restore the spot the user dragged it to, if that screen still exists.
    let saved = lock(&app.state::<AppState>().settings).indicator_position;
    let monitors: Vec<settings::Rect> = win
        .available_monitors()?
        .iter()
        .map(|m| {
            (
                m.position().x,
                m.position().y,
                m.size().width,
                m.size().height,
            )
        })
        .collect();
    let size = win.outer_size()?;
    if let Some(p) =
        saved.filter(|&p| settings::position_visible(p, (size.width, size.height), &monitors))
    {
        win.set_position(PhysicalPosition::new(p[0], p[1]))?;
    } else if let Some(m) = win.primary_monitor()? {
        let scale = m.scale_factor();
        let msize = m.size();
        let mpos = m.position();
        let x = mpos.x + (msize.width as i32 - (w * scale) as i32) / 2;
        let y = mpos.y + msize.height as i32 - ((h + 80.0) * scale) as i32;
        win.set_position(PhysicalPosition::new(x, y))?;
    }
    Ok(())
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "show", "Show Voice", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&show, &quit])?;
    let mut tray = TrayIconBuilder::new()
        .tooltip("Voice")
        .menu(&menu)
        .on_menu_event(|app, ev| match ev.id.as_ref() {
            "show" => show_main(app),
            "quit" => {
                cancel_dictation_inner(app);
                app.exit(0);
            }
            _ => {}
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;
    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .setup(|app| {
            let handle = app.handle().clone();
            let settings_path = app.path().app_config_dir()?.join("settings.json");
            let settings = Settings::load(&settings_path);
            let dev_token = std::env::var("VOICE_API_TOKEN")
                .ok()
                .filter(|t| !t.trim().is_empty());
            app.manage(AppState {
                phase: Mutex::new(Phase::Idle),
                settings: Mutex::new(settings.clone()),
                settings_path,
                auth_token: Mutex::new(None),
                dev_token,
                active: Mutex::new(Active::default()),
                pressed_at: Mutex::new(None),
                last_result: Mutex::new(None),
                target_window: Mutex::new(None),
                key_held: Arc::new(AtomicBool::new(false)),
                move_gen: AtomicU64::new(0),
            });
            if let Err(e) = register_shortcut(&handle, &settings.shortcut) {
                eprintln!("[shortcut] {e}");
            }
            create_indicator(&handle)?;
            create_tray(&handle)?;
            Ok(())
        })
        .on_window_event(|window, event| match event {
            // Closing the main window keeps the app running in the tray.
            tauri::WindowEvent::CloseRequested { api, .. } if window.label() == "main" => {
                api.prevent_close();
                let _ = window.hide();
            }
            tauri::WindowEvent::Moved(pos) if window.label() == "indicator" => {
                remember_indicator_position(window.app_handle(), *pos);
            }
            _ => {}
        })
        .invoke_handler(tauri::generate_handler![
            get_snapshot,
            toggle_dictation,
            cancel_dictation,
            dismiss_indicator,
            save_settings,
            pause_shortcut,
            resume_shortcut,
            set_access_token,
            secure_get,
            secure_set,
            secure_remove
        ])
        .run(tauri::generate_context!())
        .expect("error while running Voice");
}
