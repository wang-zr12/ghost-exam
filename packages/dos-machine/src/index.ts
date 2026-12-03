// Isomorphic entry: pure helpers and types shared by Node and the browser.
// No Node built-ins here. The Node v86 wrapper lives at "./node".

export {
  SCREEN_COLS,
  SCREEN_ROWS,
  makeTextFrame,
  frameContains,
  frameContainsAll,
  type TextFrame,
  type ScreenPattern,
} from "./screen.ts";

export {
  MAX_CHUNK_SIZE,
  CHUNK_INTERVAL_MS,
  chunkText,
} from "./pacing.ts";

export {
  SPECIAL_MAKE_CODES,
  MODIFIER_MAKE_CODES,
  BREAK_FLAG,
  EXTENDED_PREFIX,
  isSpecialKey,
  isModifier,
  pressScancodes,
  specialKeyScancodes,
  comboScancodes,
  resolveKeyMake,
  type SpecialKey,
  type Modifier,
  type MakeCode,
} from "./keymap.ts";
