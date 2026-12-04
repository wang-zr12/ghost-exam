// Isomorphic entry: pure helpers and types shared by Node and the browser.
// No Node built-ins here. The Node v86 wrapper lives at "./node".

export {
  SCREEN_COLS,
  SCREEN_ROWS,
  DEFAULT_DOS_ATTR_BYTE,
  makeTextFrame,
  decodeAttr,
  frameContains,
  frameContainsAll,
  isFullScreenTextUi,
  type TextFrame,
  type AttrCell,
  type ScreenPattern,
} from "./screen.js";

export {
  MAX_CHUNK_SIZE,
  CHUNK_INTERVAL_MS,
  chunkText,
} from "./pacing.js";

export {
  SPECIAL_MAKE_CODES,
  MODIFIER_MAKE_CODES,
  BREAK_FLAG,
  EXTENDED_PREFIX,
  SHIFT_MAKE_CODE,
  isSpecialKey,
  isModifier,
  pressScancodes,
  specialKeyScancodes,
  comboScancodes,
  resolveKeyMake,
  resolveChar,
  charScancodes,
  textScancodes,
  type SpecialKey,
  type Modifier,
  type MakeCode,
} from "./keymap.js";
