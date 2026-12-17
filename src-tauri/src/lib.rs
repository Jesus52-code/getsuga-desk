use std::str::FromStr;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use tauri::{
    menu::{MenuBuilder, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, LogicalPosition, Manager, PhysicalPosition, State, WebviewWindow,
    WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_notification::NotificationExt;

const WINDOW_LOGICAL_WIDTH: f64 = 460.0;
const HIT_BOX_PADDING: f64 = 6.0;
const POLL_INTERVAL_MS: u64 = 45;

/// Logical pixel rectangle of the active Dynamic Island surface relative to the `main` window.
#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct IslandBounds {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Default for IslandBounds {
    fn default() -> Self {
        // Centered collapsed pill inside the 460px transparent canvas
        Self {
            x: 112.0,
            y: 8.0,
            width: 236.0,
            height: 44.0,
        }
    }
}

#[derive(Debug)]
pub struct IslandHitState {
    pub bounds: IslandBounds,
    pub force_interactive: bool,
    pub is_hidden: bool,
    pub last_ignore: Option<bool>,
}

impl Default for IslandHitState {
    fn default() -> Self {
        Self {
            bounds: IslandBounds::default(),
            force_interactive: false,
            is_hidden: false,
            last_ignore: None,
        }
    }
}

pub type SharedHitState = Arc<Mutex<IslandHitState>>;

pub struct ActiveShortcuts {
    pub command: Shortcut,
    pub visibility: Shortcut,
    pub command_menu: Option<MenuItem<tauri::Wry>>,
    pub visibility_menu: Option<MenuItem<tauri::Wry>>,
    pub suspended: bool,
    pub registered: bool,
}

pub type SharedShortcutState = Arc<Mutex<ActiveShortcuts>>;

fn parse_key_code(token: &str) -> Option<Code> {
    let lower = token.trim().to_ascii_lowercase();
    let letter = if lower.len() == 1 {
        lower.chars().next()
    } else if let Some(rest) = lower.strip_prefix("key") {
        if rest.len() == 1 {
            rest.chars().next()
        } else {
            None
        }
    } else {
        None
    };

    if let Some(ch) = letter {
        return match ch {
            'a' => Some(Code::KeyA),
            'b' => Some(Code::KeyB),
            'c' => Some(Code::KeyC),
            'd' => Some(Code::KeyD),
            'e' => Some(Code::KeyE),
            'f' => Some(Code::KeyF),
            'g' => Some(Code::KeyG),
            'h' => Some(Code::KeyH),
            'i' => Some(Code::KeyI),
            'j' => Some(Code::KeyJ),
            'k' => Some(Code::KeyK),
            'l' => Some(Code::KeyL),
            'm' => Some(Code::KeyM),
            'n' => Some(Code::KeyN),
            'o' => Some(Code::KeyO),
            'p' => Some(Code::KeyP),
            'q' => Some(Code::KeyQ),
            'r' => Some(Code::KeyR),
            's' => Some(Code::KeyS),
            't' => Some(Code::KeyT),
            'u' => Some(Code::KeyU),
            'v' => Some(Code::KeyV),
            'w' => Some(Code::KeyW),
            'x' => Some(Code::KeyX),
            'y' => Some(Code::KeyY),
            'z' => Some(Code::KeyZ),
            _ => None,
        };
    }

    let digit = if lower.len() == 1 {
        lower.chars().next().filter(|c| c.is_ascii_digit())
    } else if let Some(rest) = lower.strip_prefix("digit") {
        if rest.len() == 1 {
            rest.chars().next().filter(|c| c.is_ascii_digit())
        } else {
            None
        }
    } else {
        None
    };

    if let Some(d) = digit {
        return match d {
            '0' => Some(Code::Digit0),
            '1' => Some(Code::Digit1),
            '2' => Some(Code::Digit2),
            '3' => Some(Code::Digit3),
            '4' => Some(Code::Digit4),
            '5' => Some(Code::Digit5),
            '6' => Some(Code::Digit6),
            '7' => Some(Code::Digit7),
            '8' => Some(Code::Digit8),
            '9' => Some(Code::Digit9),
            _ => None,
        };
    }

    match lower.as_str() {
        "f1" => Some(Code::F1),
        "f2" => Some(Code::F2),
        "f3" => Some(Code::F3),
        "f4" => Some(Code::F4),
        "f5" => Some(Code::F5),
        "f6" => Some(Code::F6),
        "f7" => Some(Code::F7),
        "f8" => Some(Code::F8),
        "f9" => Some(Code::F9),
        "f10" => Some(Code::F10),
        "f11" => Some(Code::F11),
        "f12" => Some(Code::F12),
        "numpad0" => Some(Code::Numpad0),
        "numpad1" => Some(Code::Numpad1),
        "numpad2" => Some(Code::Numpad2),
        "numpad3" => Some(Code::Numpad3),
        "numpad4" => Some(Code::Numpad4),
        "numpad5" => Some(Code::Numpad5),
        "numpad6" => Some(Code::Numpad6),
        "numpad7" => Some(Code::Numpad7),
        "numpad8" => Some(Code::Numpad8),
        "numpad9" => Some(Code::Numpad9),
        "space" => Some(Code::Space),
        "tab" => Some(Code::Tab),
        "enter" | "return" => Some(Code::Enter),
        "backspace" => Some(Code::Backspace),
        "backquote" | "`" => Some(Code::Backquote),
        "minus" | "-" => Some(Code::Minus),
        "equal" | "=" => Some(Code::Equal),
        "bracketleft" | "[" => Some(Code::BracketLeft),
        "bracketright" | "]" => Some(Code::BracketRight),
        "backslash" | "\\" => Some(Code::Backslash),
        "semicolon" | ";" => Some(Code::Semicolon),
        "quote" | "'" => Some(Code::Quote),
        "comma" | "," => Some(Code::Comma),
        "period" | "." => Some(Code::Period),
        "slash" | "/" => Some(Code::Slash),
        "arrowup" | "up" => Some(Code::ArrowUp),
        "arrowdown" | "down" => Some(Code::ArrowDown),
        "arrowleft" | "left" => Some(Code::ArrowLeft),
        "arrowright" | "right" => Some(Code::ArrowRight),
        "home" => Some(Code::Home),
        "end" => Some(Code::End),
        "pageup" => Some(Code::PageUp),
        "pagedown" => Some(Code::PageDown),
        "insert" => Some(Code::Insert),
        "delete" => Some(Code::Delete),
        _ => None,
    }
}

fn parse_shortcut_str(s: &str) -> Result<Shortcut, String> {
    let trimmed = s.trim();
    if trimmed.is_empty() {
        return Err("El atajo no puede estar vacío".to_string());
    }

    let parts: Vec<&str> = trimmed.split('+').map(|p| p.trim()).collect();
    if !parts.iter().any(|p| p.is_empty()) {
        let mut mods = Modifiers::empty();
        let mut parsed_code: Option<Code> = None;
        let mut all_recognized = true;

        for part in &parts {
            let lower = part.to_ascii_lowercase();
            match lower.as_str() {
                "ctrl" | "control" => mods |= Modifiers::CONTROL,
                "cmdorctrl" | "commandorcontrol" => {
                    #[cfg(target_os = "macos")]
                    {
                        mods |= Modifiers::SUPER;
                    }
                    #[cfg(not(target_os = "macos"))]
                    {
                        mods |= Modifiers::CONTROL;
                    }
                }
                "alt" | "option" | "opt" => mods |= Modifiers::ALT,
                "shift" => mods |= Modifiers::SHIFT,
                "cmd" | "command" | "super" | "meta" | "win" => mods |= Modifiers::SUPER,
                _ => {
                    if parsed_code.is_some() {
                        all_recognized = false;
                        break;
                    }
                    if let Some(code) = parse_key_code(part) {
                        parsed_code = Some(code);
                    } else {
                        all_recognized = false;
                        break;
                    }
                }
            }
        }

        if all_recognized {
            if let Some(code) = parsed_code {
                let mod_opt = if mods.is_empty() { None } else { Some(mods) };
                return Ok(Shortcut::new(mod_opt, code));
            }
        }
    }

    Shortcut::from_str(trimmed)
        .map_err(|e| format!("Formato de atajo no válido '{trimmed}': {e}"))
}

/// Positions the `main` frameless transparent window horizontally centered at `y = 0`
/// on the primary monitor (with multi-DPI physical coordinate accuracy).
pub fn position_window_top_center(window: &WebviewWindow) {
    let monitor_opt = window
        .primary_monitor()
        .ok()
        .flatten()
        .or_else(|| window.current_monitor().ok().flatten());

    if let Some(monitor) = monitor_opt {
        let mon_pos = monitor.position();
        let mon_size = monitor.size();
        let scale = monitor.scale_factor();
        let win_phys_width = window
            .outer_size()
            .map(|s| s.width as i32)
            .unwrap_or_else(|_| (WINDOW_LOGICAL_WIDTH * scale).round() as i32);

        let target_x = mon_pos.x + ((mon_size.width as i32 - win_phys_width) / 2);
        let target_y = mon_pos.y;
        let _ = window.set_position(PhysicalPosition::new(target_x, target_y));
    } else {
        let _ = window.set_position(LogicalPosition::new(0.0, 0.0));
    }
}

/// Evaluates whether the OS cursor currently lies inside the padded `IslandBounds`
/// (or `force_interactive` is active) and updates `set_ignore_cursor_events` only on transitions.
/// Lock scope never overlaps `window.*` calls to prevent Win32 message-thread deadlocks.
fn evaluate_and_apply_click_through(window: &WebviewWindow, hit_state: &SharedHitState) {
    let (bounds, force_interactive, is_hidden, last_ignore) = match hit_state.lock() {
        Ok(guard) => (
            guard.bounds,
            guard.force_interactive,
            guard.is_hidden,
            guard.last_ignore,
        ),
        Err(_) => return,
    };

    if is_hidden {
        if last_ignore != Some(true) && window.set_ignore_cursor_events(true).is_ok() {
            if let Ok(mut guard) = hit_state.lock() {
                if guard.is_hidden {
                    guard.last_ignore = Some(true);
                }
            }
        }
        return;
    }

    let should_ignore = if force_interactive {
        false
    } else {
        match (
            window.cursor_position(),
            window.outer_position(),
            window.scale_factor(),
        ) {
            (Ok(cursor), Ok(win_pos), Ok(raw_scale)) => {
                let scale = if raw_scale > 0.0 { raw_scale } else { 1.0 };
                let rel_x = (cursor.x - f64::from(win_pos.x)) / scale;
                let rel_y = (cursor.y - f64::from(win_pos.y)) / scale;

                let inside = rel_x >= (bounds.x - HIT_BOX_PADDING)
                    && rel_x <= (bounds.x + bounds.width + HIT_BOX_PADDING)
                    && rel_y >= (bounds.y - HIT_BOX_PADDING)
                    && rel_y <= (bounds.y + bounds.height + HIT_BOX_PADDING);

                !inside
            }
            _ => true,
        }
    };

    if last_ignore != Some(should_ignore) && window.set_ignore_cursor_events(should_ignore).is_ok()
    {
        if let Ok(mut guard) = hit_state.lock() {
            if guard.is_hidden || (guard.force_interactive && should_ignore) {
                return;
            }
            guard.last_ignore = Some(should_ignore);
        }
    }
}

/// Spawns a lightweight background thread (~45ms) polling cursor coordinates relative to
/// the transparent window so clicks pass seamlessly through to underlying apps/browser tabs.
fn spawn_click_through_poller(window: WebviewWindow, hit_state: SharedHitState) {
    thread::spawn(move || loop {
        evaluate_and_apply_click_through(&window, &hit_state);
        thread::sleep(Duration::from_millis(POLL_INTERVAL_MS));
    });
}

/// Helper to make the `main` window immediately visible, interactive and focused for tray/shortcut triggers.
fn activate_interactive_window(app: &AppHandle) {
    if let Some(hit_state) = app.try_state::<SharedHitState>() {
        if let Ok(mut guard) = hit_state.lock() {
            guard.is_hidden = false;
            guard.force_interactive = true;
            guard.last_ignore = Some(false);
        }
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.show();
        let _ = window.set_ignore_cursor_events(false);
        let _ = window.set_focus();
    }
}

/// Toggles the `main` Dynamic Island window between hidden (zero cursor interference) and visible.
fn toggle_window_visibility(app_handle: &AppHandle) {
    let Some(window) = app_handle.get_webview_window("main") else {
        return;
    };
    let Some(hit_state) = app_handle.try_state::<SharedHitState>() else {
        return;
    };

    let currently_hidden = {
        let state_hidden = hit_state.lock().map(|g| g.is_hidden).unwrap_or(false);
        state_hidden || !window.is_visible().unwrap_or(true)
    };

    if currently_hidden {
        if let Ok(mut guard) = hit_state.lock() {
            guard.is_hidden = false;
            guard.last_ignore = None;
        }
        let _ = window.show();
        evaluate_and_apply_click_through(&window, hit_state.inner());
    } else {
        if let Ok(mut guard) = hit_state.lock() {
            guard.is_hidden = true;
            guard.force_interactive = false;
            guard.last_ignore = Some(true);
        }
        let _ = window.set_ignore_cursor_events(true);
        let _ = window.hide();
        let _ = app_handle.emit("getsuga://tray-action", "collapse");
        let _ = app_handle.emit("getsuga://window-blur", ());
    }
}

fn setup_global_shortcut(app: &tauri::App, shortcut_state: SharedShortcutState) -> tauri::Result<()> {
    let (toggle_shortcut, visibility_shortcut) = match shortcut_state.lock() {
        Ok(guard) => (guard.command, guard.visibility),
        Err(_) => return Ok(()),
    };

    let handler_state = shortcut_state.clone();
    app.handle().plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(move |app_handle, shortcut, event| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                let (command, visibility, suspended) = match handler_state.lock() {
                    Ok(guard) => (guard.command, guard.visibility, guard.suspended),
                    Err(_) => return,
                };
                if suspended {
                    return;
                }
                if shortcut == &command {
                    activate_interactive_window(app_handle);
                    let _ = app_handle.emit("getsuga://toggle-command", ());
                } else if shortcut == &visibility {
                    toggle_window_visibility(app_handle);
                }
            })
            .build(),
    )?;

    let mut any_registered = false;
    if let Err(err) = app.global_shortcut().register(toggle_shortcut) {
        eprintln!(
            "[getsuga-desk] Warning: failed to register initial command global shortcut: {err}"
        );
    } else {
        any_registered = true;
    }

    if let Err(err) = app.global_shortcut().register(visibility_shortcut) {
        eprintln!(
            "[getsuga-desk] Warning: failed to register initial visibility global shortcut: {err}"
        );
    } else {
        any_registered = true;
    }

    if any_registered {
        if let Ok(mut guard) = shortcut_state.lock() {
            guard.registered = true;
        }
    }

    Ok(())
}

fn setup_system_tray(app: &tauri::App, shortcut_state: &SharedShortcutState) -> tauri::Result<()> {
    let toggle_visibility_item = MenuItem::with_id(
        app,
        "toggle-visibility",
        "Mostrar / Ocultar Burbuja (Ctrl+Shift+Space)",
        true,
        None::<&str>,
    )?;
    let expand_item = MenuItem::with_id(app, "expand", "Expandir Isla", true, None::<&str>)?;
    let command_item = MenuItem::with_id(
        app,
        "command",
        "Command Palette (Ctrl+Space)",
        true,
        None::<&str>,
    )?;

    if let Ok(mut guard) = shortcut_state.lock() {
        guard.command_menu = Some(command_item.clone());
        guard.visibility_menu = Some(toggle_visibility_item.clone());
    }
    let mute_item = MenuItem::with_id(
        app,
        "mute",
        "Silenciar / Activar Audio",
        true,
        None::<&str>,
    )?;
    let reset_pos_item =
        MenuItem::with_id(app, "reset-pos", "Restablecer Posición", true, None::<&str>)?;
    let quit_item = MenuItem::with_id(app, "quit", "Salir", true, None::<&str>)?;

    let menu = MenuBuilder::new(app)
        .item(&toggle_visibility_item)
        .separator()
        .item(&expand_item)
        .item(&command_item)
        .item(&mute_item)
        .item(&reset_pos_item)
        .separator()
        .item(&quit_item)
        .build()?;

    let mut tray_builder = TrayIconBuilder::with_id("getsuga-tray")
        .tooltip("Getsuga Desk")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app_handle, event| match event.id.as_ref() {
            "toggle-visibility" => {
                toggle_window_visibility(app_handle);
            }
            "expand" => {
                activate_interactive_window(app_handle);
                let _ = app_handle.emit("getsuga://tray-action", "expand");
            }
            "command" => {
                activate_interactive_window(app_handle);
                let _ = app_handle.emit("getsuga://tray-action", "command");
            }
            "mute" => {
                let _ = app_handle.emit("getsuga://tray-action", "mute");
            }
            "reset-pos" => {
                if let Some(hit_state) = app_handle.try_state::<SharedHitState>() {
                    if let Ok(mut guard) = hit_state.lock() {
                        guard.is_hidden = false;
                        guard.last_ignore = None;
                    }
                }
                if let Some(window) = app_handle.get_webview_window("main") {
                    let _ = window.show();
                    position_window_top_center(&window);
                    if let Some(hit_state) = app_handle.try_state::<SharedHitState>() {
                        evaluate_and_apply_click_through(&window, hit_state.inner());
                    }
                }
                let _ = app_handle.emit("getsuga://tray-action", "reset-pos");
            }
            "quit" => {
                app_handle.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                let app_handle = tray.app_handle();
                activate_interactive_window(app_handle);
                let _ = app_handle.emit("getsuga://tray-action", "expand");
            }
        });

    if let Some(icon) = app.default_window_icon().cloned() {
        tray_builder = tray_builder.icon(icon);
    }

    let _tray = tray_builder.build(app)?;
    Ok(())
}

#[tauri::command]
fn send_native_notification(app: AppHandle, title: String, body: String) -> Result<(), String> {
    app.notification()
        .builder()
        .title(title)
        .body(body)
        .show()
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn update_island_bounds(
    window: WebviewWindow,
    state: State<'_, SharedHitState>,
    bounds: IslandBounds,
) -> Result<(), String> {
    if bounds.x.is_finite()
        && bounds.y.is_finite()
        && bounds.width.is_finite()
        && bounds.height.is_finite()
        && bounds.width > 0.0
        && bounds.height > 0.0
    {
        if let Ok(mut guard) = state.lock() {
            guard.bounds = bounds;
            if !guard.is_hidden {
                guard.last_ignore = None;
            }
        }
        evaluate_and_apply_click_through(&window, state.inner());
    }
    Ok(())
}

#[tauri::command]
fn set_force_interactive(
    window: WebviewWindow,
    state: State<'_, SharedHitState>,
    interactive: bool,
) -> Result<(), String> {
    let mut hidden_now = false;
    if let Ok(mut guard) = state.lock() {
        guard.force_interactive = interactive;
        hidden_now = guard.is_hidden;
        if !hidden_now {
            if interactive {
                guard.last_ignore = Some(false);
            } else {
                guard.last_ignore = None;
            }
        }
    }

    if hidden_now {
        return Ok(());
    }

    if interactive {
        window
            .set_ignore_cursor_events(false)
            .map_err(|e| e.to_string())?;
    } else {
        evaluate_and_apply_click_through(&window, state.inner());
    }
    Ok(())
}

#[tauri::command]
fn set_click_through(
    window: WebviewWindow,
    state: State<'_, SharedHitState>,
    ignore: bool,
) -> Result<(), String> {
    if let Ok(mut guard) = state.lock() {
        guard.last_ignore = Some(ignore);
    }
    window
        .set_ignore_cursor_events(ignore)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn start_island_drag(
    window: WebviewWindow,
    state: State<'_, SharedHitState>,
) -> Result<(), String> {
    if let Ok(mut guard) = state.lock() {
        guard.last_ignore = Some(false);
    }
    let _ = window.set_ignore_cursor_events(false);
    window.start_dragging().map_err(|e| e.to_string())
}

#[tauri::command]
fn hide_island_window(
    window: WebviewWindow,
    state: State<'_, SharedHitState>,
) -> Result<(), String> {
    if let Ok(mut guard) = state.lock() {
        guard.is_hidden = true;
        guard.force_interactive = false;
        guard.last_ignore = Some(true);
    }
    let _ = window.set_ignore_cursor_events(true);
    window.hide().map_err(|e| e.to_string())
}

#[tauri::command]
fn show_island_window(
    window: WebviewWindow,
    state: State<'_, SharedHitState>,
) -> Result<(), String> {
    if let Ok(mut guard) = state.lock() {
        guard.is_hidden = false;
        guard.last_ignore = None;
    }
    window.show().map_err(|e| e.to_string())?;
    evaluate_and_apply_click_through(&window, state.inner());
    Ok(())
}

#[tauri::command]
fn update_global_shortcuts(
    app: AppHandle,
    state: State<'_, SharedShortcutState>,
    command_shortcut: String,
    visibility_shortcut: String,
) -> Result<(), String> {
    let cmd_trimmed = command_shortcut.trim();
    let vis_trimmed = visibility_shortcut.trim();

    let new_cmd = parse_shortcut_str(cmd_trimmed)?;
    let new_vis = parse_shortcut_str(vis_trimmed)?;

    if new_cmd == new_vis {
        return Err("Ambos atajos no pueden usar la misma combinación".to_string());
    }

    let (old_cmd, old_vis, cmd_menu, vis_menu) = {
        let guard = state
            .lock()
            .map_err(|_| "Error interno al acceder al estado de atajos".to_string())?;
        (
            guard.command,
            guard.visibility,
            guard.command_menu.clone(),
            guard.visibility_menu.clone(),
        )
    };

    let gs = app.global_shortcut();
    let _ = gs.unregister(old_cmd);
    let _ = gs.unregister(old_vis);

    if gs.register(new_cmd).is_err() {
        let _ = gs.register(old_cmd);
        let _ = gs.register(old_vis);
        if let Ok(mut guard) = state.lock() {
            guard.registered = true;
        }
        return Err(format!(
            "El atajo '{}' está ocupado por otra aplicación",
            cmd_trimmed
        ));
    }

    if gs.register(new_vis).is_err() {
        let _ = gs.unregister(new_cmd);
        let _ = gs.register(old_cmd);
        let _ = gs.register(old_vis);
        if let Ok(mut guard) = state.lock() {
            guard.registered = true;
        }
        return Err(format!(
            "El atajo '{}' está ocupado por otra aplicación",
            vis_trimmed
        ));
    }

    if let Ok(mut guard) = state.lock() {
        guard.command = new_cmd;
        guard.visibility = new_vis;
        guard.registered = true;
    }

    if let Some(cmd_item) = cmd_menu {
        let _ = cmd_item.set_text(format!("Command Palette ({cmd_trimmed})"));
    }
    if let Some(vis_item) = vis_menu {
        let _ = vis_item.set_text(format!("Mostrar / Ocultar Burbuja ({vis_trimmed})"));
    }

    Ok(())
}

#[tauri::command]
fn set_shortcuts_suspended(
    app: AppHandle,
    state: State<'_, SharedShortcutState>,
    suspended: bool,
) -> Result<(), String> {
    let (cmd, vis, was_registered) = {
        let mut guard = state
            .lock()
            .map_err(|_| "Error interno al acceder al estado de atajos".to_string())?;
        let prev_reg = guard.registered;
        guard.suspended = suspended;
        if suspended {
            guard.registered = false;
        } else {
            guard.registered = true;
        }
        (guard.command, guard.visibility, prev_reg)
    };

    let gs = app.global_shortcut();
    if suspended {
        if was_registered {
            let _ = gs.unregister(cmd);
            let _ = gs.unregister(vis);
        }
    } else if !was_registered {
        let _ = gs.register(cmd);
        let _ = gs.register(vis);
    }

    Ok(())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared_hit_state: SharedHitState = Arc::new(Mutex::new(IslandHitState::default()));

    #[cfg(target_os = "macos")]
    let default_modifier = Modifiers::SUPER;
    #[cfg(not(target_os = "macos"))]
    let default_modifier = Modifiers::CONTROL;

    let shared_shortcut_state: SharedShortcutState = Arc::new(Mutex::new(ActiveShortcuts {
        command: Shortcut::new(Some(default_modifier), Code::Space),
        visibility: Shortcut::new(Some(default_modifier | Modifiers::SHIFT), Code::Space),
        command_menu: None,
        visibility_menu: None,
        suspended: false,
        registered: false,
    }));

    tauri::Builder::default()
        .manage(shared_hit_state.clone())
        .manage(shared_shortcut_state.clone())
        .plugin(tauri_plugin_notification::init())
        .setup(move |app| {
            setup_global_shortcut(app, shared_shortcut_state.clone())?;
            setup_system_tray(app, &shared_shortcut_state)?;

            if let Some(main_window) = app.get_webview_window("main") {
                position_window_top_center(&main_window);
                let _ = main_window.set_ignore_cursor_events(true);
                if let Ok(mut guard) = shared_hit_state.lock() {
                    guard.last_ignore = Some(true);
                }
                spawn_click_through_poller(main_window, shared_hit_state.clone());
            }

            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::Focused(false) = event {
                    if let Some(hit_state) = window.try_state::<SharedHitState>() {
                        if let Ok(mut guard) = hit_state.lock() {
                            guard.force_interactive = false;
                            if !guard.is_hidden {
                                guard.last_ignore = None;
                            }
                        }
                    }
                    let _ = window.app_handle().emit("getsuga://window-blur", ());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            send_native_notification,
            update_island_bounds,
            set_force_interactive,
            set_click_through,
            start_island_drag,
            hide_island_window,
            show_island_window,
            update_global_shortcuts,
            set_shortcuts_suspended,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Getsuga Desk Tauri application");
}
