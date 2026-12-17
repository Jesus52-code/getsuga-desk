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

fn setup_global_shortcut(app: &tauri::App) -> tauri::Result<()> {
    #[cfg(target_os = "macos")]
    let modifier = Modifiers::SUPER;
    #[cfg(not(target_os = "macos"))]
    let modifier = Modifiers::CONTROL;

    let toggle_shortcut = Shortcut::new(Some(modifier), Code::Space);
    let visibility_shortcut = Shortcut::new(Some(modifier | Modifiers::SHIFT), Code::Space);

    app.handle().plugin(
        tauri_plugin_global_shortcut::Builder::new()
            .with_handler(move |app_handle, shortcut, event| {
                if event.state != ShortcutState::Pressed {
                    return;
                }
                if shortcut == &toggle_shortcut {
                    activate_interactive_window(app_handle);
                    let _ = app_handle.emit("getsuga://toggle-command", ());
                } else if shortcut == &visibility_shortcut {
                    toggle_window_visibility(app_handle);
                }
            })
            .build(),
    )?;

    if let Err(err) = app.global_shortcut().register(toggle_shortcut) {
        eprintln!(
            "[getsuga-desk] Warning: failed to register CommandOrControl+Space global shortcut: {err}"
        );
    }

    if let Err(err) = app.global_shortcut().register(visibility_shortcut) {
        eprintln!(
            "[getsuga-desk] Warning: failed to register CommandOrControl+Shift+Space global shortcut: {err}"
        );
    }

    Ok(())
}

fn setup_system_tray(app: &tauri::App) -> tauri::Result<()> {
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let shared_hit_state: SharedHitState = Arc::new(Mutex::new(IslandHitState::default()));

    tauri::Builder::default()
        .manage(shared_hit_state.clone())
        .plugin(tauri_plugin_notification::init())
        .setup(move |app| {
            setup_global_shortcut(app)?;
            setup_system_tray(app)?;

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
        ])
        .run(tauri::generate_context!())
        .expect("error while running Getsuga Desk Tauri application");
}
