// Key capture (R5.2, R5.3, R6.3). Map a DOM keyboard event to either printable
// text (a `type` burst) or a named key (a `press` burst), decide which keys are
// always routed to the machine (Esc, Tab, F1-F10), and compose a latched
// Alt/Ctrl with a letter into the `alt+<letter>`/`ctrl+<letter>` combo name.
//
// Pure: it reads a minimal event shape, not the live DOM, so it carries unit
// and property tests with no browser. The React layer passes real
// KeyboardEvents; this module never touches the emulator.

import type { KeyName } from "@ghost-exam/contracts";

/** The subset of a DOM KeyboardEvent this module reads. */
export interface KeyEventLike {
  readonly key: string;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
}

/** A latched on-screen modifier, or none. */
export type Latch = "alt" | "ctrl" | null;

/** The capture result: printable text, a named key, or ignore. */
export type Capture =
  | { readonly kind: "type"; readonly text: string }
  | { readonly kind: "press"; readonly key: KeyName }
  | { readonly kind: "ignore" };

// DOM `key` values for the special keys we press, mapped to contracts KeyName.
const SPECIAL_BY_DOM_KEY: Readonly<Record<string, KeyName>> = {
  Enter: "enter",
  Escape: "esc",
  Tab: "tab",
  Backspace: "backspace",
  ArrowUp: "up",
  ArrowDown: "down",
  ArrowLeft: "left",
  ArrowRight: "right",
  Home: "home",
  End: "end",
  PageUp: "pgup",
  PageDown: "pgdn",
  Delete: "del",
  F1: "f1",
  F2: "f2",
  F3: "f3",
  F4: "f4",
  F5: "f5",
  F6: "f6",
  F7: "f7",
  F8: "f8",
  F9: "f9",
  F10: "f10",
};

// Keys that always go to the DOS machine while the screen has focus, even
// though a browser would otherwise act on them (design renderer rule 10).
const ALWAYS_ROUTED = new Set<KeyName>([
  "esc",
  "tab",
  "f1",
  "f2",
  "f3",
  "f4",
  "f5",
  "f6",
  "f7",
  "f8",
  "f9",
  "f10",
]);

/** Is this named key always routed to the machine? */
export function isAlwaysRouted(key: KeyName): boolean {
  return ALWAYS_ROUTED.has(key);
}

const LETTER = /^[a-z]$/;

/**
 * Compose a latched modifier and a single letter into the combo key name, or
 * null when the latch is off or the key is not a single a-z letter.
 */
export function composeCombo(latch: Latch, char: string): KeyName | null {
  if (latch === null) return null;
  const lower = char.toLowerCase();
  if (!LETTER.test(lower)) return null;
  return `${latch}+${lower}` as KeyName;
}

/**
 * Map a key event to a capture, honouring a latched on-screen modifier and the
 * real Alt/Ctrl modifier keys. A latched or held modifier plus a letter yields
 * the combo press; a special key yields its press; a single printable
 * character yields a `type`; anything else is ignored.
 */
export function captureKey(event: KeyEventLike, latch: Latch = null): Capture {
  const special = SPECIAL_BY_DOM_KEY[event.key];
  if (special !== undefined) {
    return { kind: "press", key: special };
  }
  // A single printable character.
  if (event.key.length === 1) {
    const heldMod: Latch = event.altKey ? "alt" : event.ctrlKey ? "ctrl" : null;
    const combo = composeCombo(latch ?? heldMod, event.key);
    if (combo !== null) {
      return { kind: "press", key: combo };
    }
    // A plain character with no modifier is typed. A lone Ctrl/Alt + non-letter
    // is ignored rather than typed as a stray glyph.
    if (!event.altKey && !event.ctrlKey && latch === null) {
      return { kind: "type", text: event.key };
    }
    return { kind: "ignore" };
  }
  return { kind: "ignore" };
}
