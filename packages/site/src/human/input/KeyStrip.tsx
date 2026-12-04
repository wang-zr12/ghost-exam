import { useCallback, useState } from "react";
import type { KeyName } from "@ghost-exam/contracts";
import { composeCombo, type Latch } from "./capture.js";
import "./keystrip.css";

// The on-screen key strip (R6.1-R6.5). Esc, F1-F10, Tab, Alt, Ctrl, arrows and
// Enter, operable by pointer and keyboard, working whether or not the CRT has
// focus. Alt/Ctrl latch with a visible latched state and compose the next
// letter into `alt+<letter>`/`ctrl+<letter>`. Every key goes through the loader
// `press` the parent passes in.

export interface KeyStripProps {
  /** Send a named key through the loader. */
  onPress: (key: KeyName) => void;
  /** Disabled once the shift is over. */
  disabled?: boolean;
}

// The non-latching keys the strip offers, in a stable row order. Letters are
// typed on the real keyboard; the strip carries the special keys and the two
// latching modifiers.
const DIRECT_KEYS: { key: KeyName; label: string }[] = [
  { key: "esc", label: "Esc" },
  { key: "tab", label: "Tab" },
  { key: "enter", label: "Enter" },
  { key: "up", label: "↑" },
  { key: "down", label: "↓" },
  { key: "left", label: "←" },
  { key: "right", label: "→" },
];

const FN_KEYS: KeyName[] = ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10"];

export function KeyStrip({ onPress, disabled = false }: KeyStripProps): React.JSX.Element {
  const [latch, setLatch] = useState<Latch>(null);

  const toggleLatch = useCallback((mod: "alt" | "ctrl") => {
    setLatch((current) => (current === mod ? null : mod));
  }, []);

  // A latched modifier composes with the next letter typed on the real
  // keyboard; from the strip, a direct key fires on its own (a modifier can't
  // compose with Enter/arrows here), and the latch clears after use.
  const pressDirect = useCallback(
    (key: KeyName) => {
      if (disabled) return;
      onPress(key);
      if (latch !== null) setLatch(null);
    },
    [disabled, latch, onPress],
  );

  // Clicking a letter button on the strip while latched sends the combo. The
  // strip exposes a-z only when a modifier is latched, to keep the combo path
  // reachable without the real keyboard.
  const pressComboLetter = useCallback(
    (letter: string) => {
      if (disabled || latch === null) return;
      const combo = composeCombo(latch, letter);
      if (combo) onPress(combo);
      setLatch(null);
    },
    [disabled, latch, onPress],
  );

  return (
    <div className="keystrip" role="group" aria-label="On-screen keys">
      <div className="keystrip__row">
        {DIRECT_KEYS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            className="keystrip__key"
            disabled={disabled}
            onClick={() => pressDirect(key)}
            aria-label={key}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className="keystrip__key keystrip__key--mod"
          disabled={disabled}
          aria-pressed={latch === "alt"}
          data-latched={latch === "alt" ? "on" : "off"}
          onClick={() => toggleLatch("alt")}
        >
          Alt
        </button>
        <button
          type="button"
          className="keystrip__key keystrip__key--mod"
          disabled={disabled}
          aria-pressed={latch === "ctrl"}
          data-latched={latch === "ctrl" ? "on" : "off"}
          onClick={() => toggleLatch("ctrl")}
        >
          Ctrl
        </button>
      </div>
      <div className="keystrip__row keystrip__row--fn">
        {FN_KEYS.map((key) => (
          <button
            key={key}
            type="button"
            className="keystrip__key keystrip__key--fn"
            disabled={disabled}
            onClick={() => pressDirect(key)}
            aria-label={key}
          >
            {key.toUpperCase()}
          </button>
        ))}
      </div>
      {latch !== null && (
        <div className="keystrip__combo" aria-label={`${latch} plus a letter`}>
          <span className="keystrip__combo-hint mono">
            {latch}+ press a letter:
          </span>
          {"abcdefghijklmnopqrstuvwxyz".split("").map((letter) => (
            <button
              key={letter}
              type="button"
              className="keystrip__letter"
              disabled={disabled}
              onClick={() => pressComboLetter(letter)}
              aria-label={`${latch}+${letter}`}
            >
              {letter.toUpperCase()}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
