import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { IslandBounds } from '../types/getsuga';

export type TrayAction = 'expand' | 'collapse' | 'command' | 'mute' | 'reset-pos';

const TRAY_ACTIONS: ReadonlySet<TrayAction> = new Set<TrayAction>([
  'expand',
  'collapse',
  'command',
  'mute',
  'reset-pos',
]);

let lastSentBounds: IslandBounds | null = null;

function roundCoord(value: number): number {
  return Math.round(value * 2) / 2;
}

/**
 * Safely detects whether the app is running inside the Tauri v2 WebView runtime.
 * Returns `false` in standard browser / Vite dev server environments so all bridge
 * calls degrade to clean no-ops without throwing.
 */
export function isTauriEnv(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return Boolean(
    (window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__
  );
}

/**
 * Directly toggles OS-level cursor event pass-through on the transparent window.
 */
export async function setClickThrough(ignore: boolean): Promise<void> {
  if (!isTauriEnv()) {
    return;
  }
  try {
    await invoke('set_click_through', { ignore });
  } catch {
    // Graceful no-op if window handle is transiently unavailable
  }
}

/**
 * Initiates native OS window dragging (`start_island_drag`) so the frameless transparent
 * Dynamic Island window can be freely repositioned anywhere on screen.
 */
export async function startWindowDrag(): Promise<void> {
  if (!isTauriEnv()) {
    return;
  }
  try {
    await invoke('start_island_drag');
  } catch {
    // Graceful no-op if window handle is transiently unavailable
  }
}

/**
 * Hides the Dynamic Island window completely with 100% zero cursor interference.
 */
export async function hideIslandWindow(): Promise<void> {
  if (!isTauriEnv()) {
    return;
  }
  try {
    await invoke('hide_island_window');
  } catch {
    // Graceful no-op if window handle is transiently unavailable
  }
}

/**
 * Restores a hidden Dynamic Island window and re-evaluates dynamic hit-box click-through.
 */
export async function showIslandWindow(): Promise<void> {
  if (!isTauriEnv()) {
    return;
  }
  try {
    await invoke('show_island_window');
  } catch {
    // Graceful no-op if window handle is transiently unavailable
  }
}

/**
 * Forces the Tauri window to remain interactive (disabling click-through) while
 * the island is pinned, Command Palette is open, or an active alert requires action.
 */
export async function setForceInteractive(interactive: boolean): Promise<void> {
  if (!isTauriEnv()) {
    return;
  }
  try {
    await invoke('set_force_interactive', { interactive });
  } catch {
    // Graceful no-op if window handle is transiently unavailable
  }
}

/**
 * Reports the current logical bounding box (relative to the Tauri window) of the
 * visible Dynamic Island card so the Rust hit-box poller enables interaction only
 * inside the active island region.
 */
export async function updateIslandBounds(bounds: IslandBounds): Promise<void> {
  if (!isTauriEnv()) {
    return;
  }
  if (
    !Number.isFinite(bounds.x) ||
    !Number.isFinite(bounds.y) ||
    !Number.isFinite(bounds.width) ||
    !Number.isFinite(bounds.height) ||
    bounds.width <= 0 ||
    bounds.height <= 0
  ) {
    return;
  }

  const normalized: IslandBounds = {
    x: roundCoord(bounds.x),
    y: roundCoord(bounds.y),
    width: roundCoord(bounds.width),
    height: roundCoord(bounds.height),
  };

  if (
    lastSentBounds !== null &&
    lastSentBounds.x === normalized.x &&
    lastSentBounds.y === normalized.y &&
    lastSentBounds.width === normalized.width &&
    lastSentBounds.height === normalized.height
  ) {
    return;
  }

  lastSentBounds = normalized;
  try {
    await invoke('update_island_bounds', { bounds: normalized });
  } catch {
    lastSentBounds = null;
  }
}

/**
 * Dispatches a native OS desktop notification via `tauri-plugin-notification`
 * (with silent Web Notification fallback if already granted in browser mode).
 */
export async function sendNativeNotification(
  title: string,
  body: string
): Promise<void> {
  if (!isTauriEnv()) {
    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(title, { body, silent: true });
      } catch {
        // Ignore browser notification restrictions
      }
    }
    return;
  }

  try {
    await invoke('send_native_notification', { title, body });
  } catch {
    // Prevent unhandled rejections if OS notifications are disabled by system policy
  }
}

/**
 * Dynamically updates both global shortcuts in Rust with atomic rollback on OS conflict,
 * and updates the System Tray menu labels to match.
 */
export async function updateGlobalShortcuts(
  commandShortcut: string,
  visibilityShortcut: string
): Promise<{ ok: boolean; error?: string }> {
  const cmd = commandShortcut.trim();
  const vis = visibilityShortcut.trim();

  if (!cmd || !vis) {
    return { ok: false, error: 'El atajo no puede estar vacío' };
  }

  if (cmd.toLowerCase() === vis.toLowerCase()) {
    return { ok: false, error: 'Ambos atajos no pueden usar la misma combinación' };
  }

  if (!isTauriEnv()) {
    return { ok: true };
  }

  try {
    await invoke('update_global_shortcuts', {
      commandShortcut: cmd,
      visibilityShortcut: vis,
    });
    return { ok: true };
  } catch (err) {
    const message =
      typeof err === 'string'
        ? err
        : err instanceof Error
        ? err.message
        : String(err);
    return { ok: false, error: message };
  }
}

/**
 * Temporarily suspends/resumes OS global shortcuts while the user is recording
 * a new key combination in the UI so pressing the current shortcut does not
 * hijack focus or hide the window mid-recording.
 */
export async function setShortcutsSuspended(suspended: boolean): Promise<void> {
  if (!isTauriEnv()) {
    return;
  }
  try {
    await invoke('set_shortcuts_suspended', { suspended });
  } catch {
    // Graceful no-op if window handle is transiently unavailable
  }
}

/**
 * Subscribes to the global Command Palette shortcut event emitted by Rust.
 */
export async function onToggleCommandPalette(
  handler: () => void
): Promise<() => void> {
  if (!isTauriEnv()) {
    return () => {};
  }
  try {
    const unlisten = await listen('getsuga://toggle-command', () => {
      handler();
    });
    return () => {
      unlisten();
    };
  } catch {
    return () => {};
  }
}

/**
 * Subscribes to native window blur (`WindowEvent::Focused(false)`) so pinned UI
 * can automatically collapse when clicking outside Getsuga Desk.
 */
export async function onWindowBlur(handler: () => void): Promise<() => void> {
  if (!isTauriEnv()) {
    return () => {};
  }
  try {
    const unlisten = await listen('getsuga://window-blur', () => {
      handler();
    });
    return () => {
      unlisten();
    };
  } catch {
    return () => {};
  }
}

/**
 * Subscribes to System Tray menu actions (`expand`, `collapse`, `command`, `mute`, `reset-pos`).
 */
export async function onTrayAction(
  handler: (action: TrayAction) => void
): Promise<() => void> {
  if (!isTauriEnv()) {
    return () => {};
  }
  try {
    const unlisten = await listen<string>('getsuga://tray-action', (event) => {
      const action = event.payload;
      if (TRAY_ACTIONS.has(action as TrayAction)) {
        handler(action as TrayAction);
      }
    });
    return () => {
      unlisten();
    };
  } catch {
    return () => {};
  }
}
