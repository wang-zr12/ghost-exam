import { describe, expect, it } from "vitest";

import {
  BREAK_FLAG,
  EXTENDED_PREFIX,
  SPECIAL_MAKE_CODES,
  comboScancodes,
  isModifier,
  isSpecialKey,
  pressScancodes,
  resolveKeyMake,
  specialKeyScancodes,
} from "../src/keymap.ts";

describe("keymap (steering: make codes and combos)", () => {
  it("R-KEY.1: a one-byte key presses as [make, make|0x80]", () => {
    // enter make code is 0x1C.
    expect(specialKeyScancodes("enter")).toEqual([0x1c, 0x1c | BREAK_FLAG]);
    expect(specialKeyScancodes("esc")).toEqual([0x01, 0x81]);
    expect(specialKeyScancodes("tab")).toEqual([0x0f, 0x8f]);
    expect(specialKeyScancodes("backspace")).toEqual([0x0e, 0x8e]);
  });

  it("R-KEY.2: an extended key is prefixed with 0xE0 on make and break", () => {
    // up is E0 48; pressed it is E0 48 E0 C8.
    expect(specialKeyScancodes("up")).toEqual([0xe0, 0x48, 0xe0, 0xc8]);
    expect(specialKeyScancodes("del")).toEqual([0xe0, 0x53, 0xe0, 0xd3]);
    expect(specialKeyScancodes("pgdn")).toEqual([0xe0, 0x51, 0xe0, 0xd1]);
  });

  it("R-KEY.3: F-keys map to 0x3B..0x44", () => {
    expect(SPECIAL_MAKE_CODES.f1).toEqual([0x3b]);
    expect(SPECIAL_MAKE_CODES.f10).toEqual([0x44]);
    expect(specialKeyScancodes("f2")).toEqual([0x3c, 0xbc]);
  });

  it("R-KEY.4: alt+f is 38 21 A1 B8 (the steering's worked example)", () => {
    expect(comboScancodes(["alt"], "f")).toEqual([0x38, 0x21, 0xa1, 0xb8]);
  });

  it("R-KEY.5: ctrl+a presses ctrl, a, releases a, then ctrl", () => {
    // ctrl make 1D, a make 1E, a break 9E, ctrl break 9D.
    expect(comboScancodes(["ctrl"], "a")).toEqual([0x1d, 0x1e, 0x9e, 0x9d]);
  });

  it("R-KEY.6: a combo on an extended key keeps the 0xE0 prefix", () => {
    // ctrl + end (E0 4F): 1D E0 4F E0 CF 9D.
    expect(comboScancodes(["ctrl"], "end")).toEqual([
      0x1d,
      EXTENDED_PREFIX,
      0x4f,
      EXTENDED_PREFIX,
      0xcf,
      0x9d,
    ]);
  });

  it("R-KEY.7: pressScancodes rejects an empty make code", () => {
    expect(() => pressScancodes([])).toThrow();
  });

  it("R-KEY.8: resolveKeyMake throws on an unmapped character", () => {
    expect(() => resolveKeyMake("%")).toThrow();
    expect(resolveKeyMake("f")).toEqual([0x21]);
    expect(resolveKeyMake("A")).toEqual([0x1e]); // case-insensitive
  });

  it("R-KEY.9: guards narrow known keys and modifiers", () => {
    expect(isSpecialKey("enter")).toBe(true);
    expect(isSpecialKey("nope")).toBe(false);
    expect(isModifier("alt")).toBe(true);
    expect(isModifier("shift")).toBe(false);
  });

  it("R-KEY.10: comboScancodes requires at least one modifier", () => {
    expect(() => comboScancodes([], "f")).toThrow();
  });
});
