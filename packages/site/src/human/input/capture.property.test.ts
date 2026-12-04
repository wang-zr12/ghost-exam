import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { KeyName } from "@ghost-exam/contracts";
import { captureKey, composeCombo, isAlwaysRouted } from "./capture.js";

// R5.2 / R5.3 / R6.3: every captured key maps to a valid contracts KeyName or
// printable text; Esc/Tab/F-keys are always routed; a latched modifier plus a
// letter yields exactly the combo name.

const validKeyNames = new Set(KeyName.options as string[]);

const SPECIAL_DOM_KEYS = [
  "Enter",
  "Escape",
  "Tab",
  "Backspace",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Delete",
  "F1",
  "F5",
  "F10",
];

describe("captureKey (R5.2, R5.3, R6.3)", () => {
  it("Esc, Tab and F-keys are always routed to the machine (R5.3)", () => {
    for (const key of ["esc", "tab", "f1", "f10"] as const) {
      expect(isAlwaysRouted(key)).toBe(true);
    }
  });

  it("a latched Alt plus a letter yields exactly alt+<letter> (R6.3)", () => {
    expect(captureKey({ key: "f" }, "alt")).toEqual({ kind: "press", key: "alt+f" });
    expect(composeCombo("ctrl", "C")).toBe("ctrl+c");
    expect(composeCombo(null, "c")).toBeNull();
    expect(composeCombo("alt", "1")).toBeNull();
  });

  it("every special DOM key maps to a valid KeyName (R5.3)", () => {
    for (const domKey of SPECIAL_DOM_KEYS) {
      const cap = captureKey({ key: domKey });
      expect(cap.kind).toBe("press");
      if (cap.kind === "press") expect(validKeyNames.has(cap.key)).toBe(true);
    }
  });

  it("a plain printable character is typed verbatim (R5.2)", () => {
    fc.assert(
      fc.property(
        fc.constantFrom(..."ABCabc0123 .$".split("")),
        (char) => {
          expect(captureKey({ key: char })).toEqual({ kind: "type", text: char });
        },
      ),
    );
  });

  it("every capture is a valid KeyName press, printable text, or ignore (R5.2, R5.3)", () => {
    const keyArb = fc.oneof(
      fc.constantFrom(...SPECIAL_DOM_KEYS),
      fc.constantFrom(..."ABCabc0 .".split("")),
      fc.constantFrom("Shift", "Control", "Alt", "Meta", "CapsLock"),
    );
    const latchArb = fc.constantFrom("alt", "ctrl", null) as fc.Arbitrary<
      "alt" | "ctrl" | null
    >;
    fc.assert(
      fc.property(keyArb, latchArb, fc.boolean(), fc.boolean(), (key, latch, altKey, ctrlKey) => {
        const cap = captureKey({ key, altKey, ctrlKey }, latch);
        if (cap.kind === "press") {
          expect(validKeyNames.has(cap.key)).toBe(true);
        } else if (cap.kind === "type") {
          expect(cap.text.length).toBe(1);
        } else {
          expect(cap.kind).toBe("ignore");
        }
      }),
    );
  });
});
