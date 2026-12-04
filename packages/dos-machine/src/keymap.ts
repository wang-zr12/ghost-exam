// Scancode map for the DOS machine, straight from the measured facts in
// .kiro/steering/dos-machine.md. Make codes only; a break code is make | 0x80,
// and an extended key is prefixed with 0xE0 on both make and break.
//
// This module is pure and isomorphic: no I/O, no Node built-ins.

/** A special (non-printable) key the keyboard driver knows how to press. */
export type SpecialKey =
  | "enter"
  | "esc"
  | "tab"
  | "backspace"
  | "up"
  | "down"
  | "left"
  | "right"
  | "home"
  | "end"
  | "pgup"
  | "pgdn"
  | "del"
  | "f1"
  | "f2"
  | "f3"
  | "f4"
  | "f5"
  | "f6"
  | "f7"
  | "f8"
  | "f9"
  | "f10";

/** A modifier that can be held while another key is pressed. */
export type Modifier = "alt" | "ctrl";

/** Make code for a key: a single byte, or [0xE0, byte] for an extended key. */
export type MakeCode = readonly number[];

/** Make codes for every special key, exactly as the steering table lists them. */
export const SPECIAL_MAKE_CODES: Readonly<Record<SpecialKey, MakeCode>> = {
  enter: [0x1c],
  esc: [0x01],
  tab: [0x0f],
  backspace: [0x0e],
  up: [0xe0, 0x48],
  down: [0xe0, 0x50],
  left: [0xe0, 0x4b],
  right: [0xe0, 0x4d],
  home: [0xe0, 0x47],
  end: [0xe0, 0x4f],
  pgup: [0xe0, 0x49],
  pgdn: [0xe0, 0x51],
  del: [0xe0, 0x53],
  f1: [0x3b],
  f2: [0x3c],
  f3: [0x3d],
  f4: [0x3e],
  f5: [0x3f],
  f6: [0x40],
  f7: [0x41],
  f8: [0x42],
  f9: [0x43],
  f10: [0x44],
};

/** Make code for each modifier (left variants). */
export const MODIFIER_MAKE_CODES: Readonly<Record<Modifier, number>> = {
  alt: 0x38,
  ctrl: 0x1d,
};

/** The byte that turns a make code into its break code. */
export const BREAK_FLAG = 0x80;

/** The prefix byte for extended keys. */
export const EXTENDED_PREFIX = 0xe0;

const SPECIAL_KEYS = new Set<string>(Object.keys(SPECIAL_MAKE_CODES));
const MODIFIERS = new Set<string>(Object.keys(MODIFIER_MAKE_CODES));

/** Narrowing guard: is this a known special key? */
export function isSpecialKey(key: string): key is SpecialKey {
  return SPECIAL_KEYS.has(key);
}

/** Narrowing guard: is this a known modifier? */
export function isModifier(key: string): key is Modifier {
  return MODIFIERS.has(key);
}

/**
 * Turn a make code into the full make-then-break scancode sequence.
 *
 * A one-byte make `[m]` becomes `[m, m | 0x80]`.
 * An extended make `[0xE0, m]` becomes `[0xE0, m, 0xE0, m | 0x80]`.
 */
export function pressScancodes(make: MakeCode): number[] {
  if (make.length === 0) {
    throw new Error("pressScancodes: empty make code");
  }
  if (make[0] === EXTENDED_PREFIX) {
    const code = make[1];
    if (code === undefined) {
      throw new Error("pressScancodes: extended make code is missing its byte");
    }
    return [EXTENDED_PREFIX, code, EXTENDED_PREFIX, code | BREAK_FLAG];
  }
  const code = make[0];
  if (code === undefined) {
    throw new Error("pressScancodes: make code is missing its byte");
  }
  return [code, code | BREAK_FLAG];
}

/** Scancodes to press a known special key once. */
export function specialKeyScancodes(key: SpecialKey): number[] {
  return pressScancodes(SPECIAL_MAKE_CODES[key]);
}

/**
 * Scancodes for a modifier+key combo: modifier make, key make, key break,
 * modifier break. For example `alt+f` is `38 21 A1 B8`.
 *
 * `key` may be a special key name or a single character, whose make code is
 * resolved against the US QWERTY base layout used by the ACME disk.
 */
export function comboScancodes(modifiers: Modifier[], key: string): number[] {
  if (modifiers.length === 0) {
    throw new Error("comboScancodes: no modifiers given; use specialKeyScancodes or type instead");
  }
  const keyMake = resolveKeyMake(key);
  const modMakes = modifiers.map((m) => MODIFIER_MAKE_CODES[m]);

  const out: number[] = [];
  for (const m of modMakes) out.push(m);
  // Key make (with extended prefix if needed).
  if (keyMake[0] === EXTENDED_PREFIX) {
    out.push(EXTENDED_PREFIX, keyMake[1] as number);
  } else {
    out.push(keyMake[0] as number);
  }
  // Key break.
  if (keyMake[0] === EXTENDED_PREFIX) {
    out.push(EXTENDED_PREFIX, (keyMake[1] as number) | BREAK_FLAG);
  } else {
    out.push((keyMake[0] as number) | BREAK_FLAG);
  }
  // Modifier breaks, in reverse press order.
  for (let i = modMakes.length - 1; i >= 0; i--) {
    out.push((modMakes[i] as number) | BREAK_FLAG);
  }
  return out;
}

/**
 * Make code for a letter/digit used in combos such as Alt+F for a menu.
 * Only the characters reference solutions actually press are mapped; an
 * unknown character throws so the caller does not send a silent no-op.
 */
export function resolveKeyMake(key: string): MakeCode {
  if (isSpecialKey(key)) return SPECIAL_MAKE_CODES[key];
  if (key.length === 1) {
    const make = LETTER_DIGIT_MAKE_CODES[key.toLowerCase()];
    if (make !== undefined) return [make];
  }
  throw new Error(
    `resolveKeyMake: no make code for '${key}'. Pass a known special key or a letter/digit used in a combo.`,
  );
}

/** Make code for the left Shift modifier, used to type upper-case / shifted glyphs. */
export const SHIFT_MAKE_CODE = 0x2a;

/**
 * US QWERTY set-1 make codes for every printable ASCII character we type as
 * scancodes, with whether Shift is held. Letters resolve by lower-case base;
 * shifted punctuation and the digits' shifted glyphs are listed explicitly.
 *
 * This feeds {@link charScancodes}, the editor keyboard path. Plain DOS/ACME
 * text still goes through keyboard_send_text; see the machine wrapper.
 */
interface KeyStroke {
  /** The base set-1 make code. */
  readonly make: number;
  /** Whether left Shift must be held for this glyph. */
  readonly shift: boolean;
}

/** Unshifted glyph for each base make code (its natural, lower-case form). */
const UNSHIFTED_GLYPH: Readonly<Record<string, number>> = {
  "`": 0x29,
  "1": 0x02,
  "2": 0x03,
  "3": 0x04,
  "4": 0x05,
  "5": 0x06,
  "6": 0x07,
  "7": 0x08,
  "8": 0x09,
  "9": 0x0a,
  "0": 0x0b,
  "-": 0x0c,
  "=": 0x0d,
  "[": 0x1a,
  "]": 0x1b,
  "\\": 0x2b,
  ";": 0x27,
  "'": 0x28,
  ",": 0x33,
  ".": 0x34,
  "/": 0x35,
  " ": 0x39,
  "\t": 0x0f,
};

/** Shifted glyph for each base make code (its upper, shifted form). */
const SHIFTED_GLYPH: Readonly<Record<string, number>> = {
  "~": 0x29,
  "!": 0x02,
  "@": 0x03,
  "#": 0x04,
  $: 0x05,
  "%": 0x06,
  "^": 0x07,
  "&": 0x08,
  "*": 0x09,
  "(": 0x0a,
  ")": 0x0b,
  _: 0x0c,
  "+": 0x0d,
  "{": 0x1a,
  "}": 0x1b,
  "|": 0x2b,
  ":": 0x27,
  '"': 0x28,
  "<": 0x33,
  ">": 0x34,
  "?": 0x35,
};

/**
 * Resolve one printable ASCII character to its Shift state and set-1 make code.
 * Letters A..Z require Shift; a..z do not. Throws on a character with no
 * US-QWERTY key, so a silent dropped character never reaches the guest.
 */
export function resolveChar(ch: string): KeyStroke {
  if (ch.length !== 1) {
    throw new Error(`resolveChar: expected a single character, got ${JSON.stringify(ch)}`);
  }
  const lower = ch.toLowerCase();
  const letter = LETTER_DIGIT_MAKE_CODES[lower];
  if (letter !== undefined && /[a-z]/.test(lower)) {
    return { make: letter, shift: ch !== lower };
  }
  const unshifted = UNSHIFTED_GLYPH[ch];
  if (unshifted !== undefined) return { make: unshifted, shift: false };
  const shifted = SHIFTED_GLYPH[ch];
  if (shifted !== undefined) return { make: shifted, shift: true };
  throw new Error(
    `resolveChar: no US-QWERTY key for ${JSON.stringify(ch)}. ` +
      "Only printable ASCII can be typed as scancodes in a full-screen program.",
  );
}

/**
 * Scancodes that type one printable ASCII character: for an unshifted glyph,
 * `[make, break]`; for a shifted glyph, `[shift make, make, break, shift
 * break]`, so case and punctuation survive in programs that read the raw
 * keyboard (FreeDOS EDIT) rather than the BIOS character path.
 */
export function charScancodes(ch: string): number[] {
  const { make, shift } = resolveChar(ch);
  const brk = make | BREAK_FLAG;
  if (shift) return [SHIFT_MAKE_CODE, make, brk, SHIFT_MAKE_CODE | BREAK_FLAG];
  return [make, brk];
}

/** Scancodes that type a whole string, concatenated in order. Pure. */
export function textScancodes(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) out.push(...charScancodes(ch));
  return out;
}

/**
 * US QWERTY set-1 make codes for letters and digits. These feed combos
 * (for example Alt+F for a menu) and the editor text path. Values are the
 * standard IBM PC/XT scancodes.
 */
const LETTER_DIGIT_MAKE_CODES: Readonly<Record<string, number>> = {
  "1": 0x02,
  "2": 0x03,
  "3": 0x04,
  "4": 0x05,
  "5": 0x06,
  "6": 0x07,
  "7": 0x08,
  "8": 0x09,
  "9": 0x0a,
  "0": 0x0b,
  q: 0x10,
  w: 0x11,
  e: 0x12,
  r: 0x13,
  t: 0x14,
  y: 0x15,
  u: 0x16,
  i: 0x17,
  o: 0x18,
  p: 0x19,
  a: 0x1e,
  s: 0x1f,
  d: 0x20,
  f: 0x21,
  g: 0x22,
  h: 0x23,
  j: 0x24,
  k: 0x25,
  l: 0x26,
  z: 0x2c,
  x: 0x2d,
  c: 0x2e,
  v: 0x2f,
  b: 0x30,
  n: 0x31,
  m: 0x32,
};
