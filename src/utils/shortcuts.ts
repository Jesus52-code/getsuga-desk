export interface ShortcutCaptureResult {
  shortcut: string | null;
  error?: string;
  isCancel?: boolean;
  isModifierOnly?: boolean;
}

const MODIFIER_CODES: ReadonlySet<string> = new Set([
  'ControlLeft',
  'ControlRight',
  'ShiftLeft',
  'ShiftRight',
  'AltLeft',
  'AltRight',
  'MetaLeft',
  'MetaRight',
  'OSLeft',
  'OSRight',
]);

const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  'Control',
  'Shift',
  'Alt',
  'AltGraph',
  'Meta',
  'OS',
]);

const SPECIAL_CODE_MAP: Readonly<Record<string, string>> = {
  Space: 'Space',
  Tab: 'Tab',
  Enter: 'Enter',
  NumpadEnter: 'Enter',
  Backspace: 'Backspace',
  Backquote: 'Backquote',
  Minus: 'Minus',
  Equal: 'Equal',
  BracketLeft: 'BracketLeft',
  BracketRight: 'BracketRight',
  Backslash: 'Backslash',
  Semicolon: 'Semicolon',
  Quote: 'Quote',
  Comma: 'Comma',
  Period: 'Period',
  Slash: 'Slash',
  ArrowUp: 'ArrowUp',
  ArrowDown: 'ArrowDown',
  ArrowLeft: 'ArrowLeft',
  ArrowRight: 'ArrowRight',
  Home: 'Home',
  End: 'End',
  PageUp: 'PageUp',
  PageDown: 'PageDown',
  Insert: 'Insert',
  Delete: 'Delete',
};

const CANONICAL_SPECIAL_TOKENS: ReadonlyMap<string, string> = new Map(
  Object.values(SPECIAL_CODE_MAP).map((token) => [token.toLowerCase(), token])
);

function isFunctionKeyToken(token: string): boolean {
  return /^F([1-9]|1[0-2])$/.test(token);
}

/**
 * Maps a DOM `KeyboardEvent.code` (with `key` fallback) into a canonical key token
 * compatible with both frontend display and Rust `tauri-plugin-global-shortcut`.
 */
export function resolveKeyTokenFromEvent(e: KeyboardEvent): string | null {
  const { code, key } = e;

  if (/^Key[A-Z]$/.test(code)) {
    return code.slice(3);
  }

  if (/^Digit[0-9]$/.test(code)) {
    return code.slice(5);
  }

  if (/^Numpad[0-9]$/.test(code)) {
    return code;
  }

  if (/^F([1-9]|1[0-2])$/.test(code)) {
    return code;
  }

  if (code in SPECIAL_CODE_MAP) {
    return SPECIAL_CODE_MAP[code];
  }

  // Fallback for environments where `e.code` may be empty
  if (key === ' ') return 'Space';
  if (/^[a-zA-Z]$/.test(key)) return key.toUpperCase();
  if (/^[0-9]$/.test(key)) return key;
  if (/^F([1-9]|1[0-2])$/i.test(key)) return key.toUpperCase();

  const lowerKey = key.toLowerCase();
  return CANONICAL_SPECIAL_TOKENS.get(lowerKey) ?? null;
}

/**
 * Normalizes an arbitrary human or persisted shortcut string (e.g. `"ctrl+space"`, `"Alt+Q"`, `"F8"`)
 * into canonical `"Ctrl+Alt+Shift+Super+<Key>"` format, or returns `null` if invalid.
 */
export function normalizeShortcutString(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const parts = trimmed.split('+').map((p) => p.trim());
  if (parts.some((p) => !p)) return null;

  let ctrl = false;
  let alt = false;
  let shift = false;
  let meta = false;
  let keyToken: string | null = null;

  for (const part of parts) {
    const lower = part.toLowerCase();
    if (lower === 'ctrl' || lower === 'control' || lower === 'commandorcontrol' || lower === 'cmdorctrl') {
      ctrl = true;
      continue;
    }
    if (lower === 'alt' || lower === 'option' || lower === 'opt') {
      alt = true;
      continue;
    }
    if (lower === 'shift') {
      shift = true;
      continue;
    }
    if (lower === 'super' || lower === 'meta' || lower === 'cmd' || lower === 'command' || lower === 'win') {
      meta = true;
      continue;
    }

    if (keyToken !== null) {
      // Multiple non-modifier keys are invalid
      return null;
    }

    if (/^[a-zA-Z]$/.test(part)) {
      keyToken = part.toUpperCase();
    } else if (/^key[a-zA-Z]$/i.test(part)) {
      keyToken = part.slice(3).toUpperCase();
    } else if (/^[0-9]$/.test(part)) {
      keyToken = part;
    } else if (/^digit[0-9]$/i.test(part)) {
      keyToken = part.slice(5);
    } else if (/^numpad[0-9]$/i.test(part)) {
      keyToken = `Numpad${part.slice(6)}`;
    } else if (/^f([1-9]|1[0-2])$/i.test(part)) {
      keyToken = part.toUpperCase();
    } else {
      const mapped = CANONICAL_SPECIAL_TOKENS.get(lower);
      if (!mapped) return null;
      keyToken = mapped;
    }
  }

  if (!keyToken) return null;

  const hasModifier = ctrl || alt || shift || meta;
  if (!hasModifier && !isFunctionKeyToken(keyToken)) {
    return null;
  }

  const tokens: string[] = [];
  if (ctrl) tokens.push('Ctrl');
  if (alt) tokens.push('Alt');
  if (shift) tokens.push('Shift');
  if (meta) tokens.push('Super');
  tokens.push(keyToken);

  return tokens.join('+');
}

/**
 * Captures and validates a global keyboard shortcut combination from a live `KeyboardEvent`.
 */
export function captureShortcutFromEvent(e: KeyboardEvent): ShortcutCaptureResult {
  if (MODIFIER_CODES.has(e.code) || MODIFIER_KEYS.has(e.key)) {
    return { shortcut: null, isModifierOnly: true };
  }

  if (e.code === 'Escape' || e.key === 'Escape') {
    if (!e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
      return { shortcut: null, isCancel: true };
    }
    return {
      shortcut: null,
      error: 'La tecla Escape está reservada para cerrar la isla',
    };
  }

  const keyToken = resolveKeyTokenFromEvent(e);
  if (!keyToken) {
    return {
      shortcut: null,
      error: 'Tecla no soportada para atajo global',
    };
  }

  const mods: string[] = [];
  if (e.ctrlKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey) mods.push('Shift');
  if (e.metaKey) mods.push('Super');

  if (mods.length === 0 && !isFunctionKeyToken(keyToken)) {
    return {
      shortcut: null,
      error: 'Incluye Ctrl, Alt o Shift (o usa F1–F12)',
    };
  }

  return {
    shortcut: [...mods, keyToken].join('+'),
  };
}

/**
 * Checks whether a DOM `KeyboardEvent` matches a configured canonical shortcut string.
 */
export function matchesShortcutEvent(e: KeyboardEvent, shortcutStr: string): boolean {
  const normalized = normalizeShortcutString(shortcutStr);
  if (!normalized) return false;

  const parts = normalized.split('+');
  const expectedKey = parts[parts.length - 1];
  const modSet = new Set(parts.slice(0, -1));

  const wantCtrl = modSet.has('Ctrl');
  const wantAlt = modSet.has('Alt');
  const wantShift = modSet.has('Shift');
  const wantSuper = modSet.has('Super');

  if (
    e.ctrlKey !== wantCtrl ||
    e.altKey !== wantAlt ||
    e.shiftKey !== wantShift ||
    e.metaKey !== wantSuper
  ) {
    return false;
  }

  const actualKey = resolveKeyTokenFromEvent(e);
  if (!actualKey) return false;

  return actualKey.toUpperCase() === expectedKey.toUpperCase();
}
