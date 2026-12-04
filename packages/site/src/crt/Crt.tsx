import { useCallback, useRef } from "react";
import type { Frame } from "../data/types.js";
import { attrRunsForRow } from "./attrRuns.js";
import { cursorGeometry, type CursorState } from "./cursor.js";
import { screenText } from "./screenText.js";
import { vgaColor } from "./vgaPalette.js";
import { replay as replayCopy } from "../copy.js";
import "./crt.css";

// The CRT renderer (R5.1, R5.2, R5.4–R5.7, R12.3). It renders a Frame as DOM
// text: one row element per line, one <span> per attribute run, so the screen is
// real, selectable text that assistive tech can read. The font is Px437 IBM VGA
// 8x16 at an 8x16 cell (640x400 at scale 1); text stays crisp with no blur,
// glow, distortion or flicker loop. The screen region is NOT a live region (the
// intent subtitle is); it carries a group role, a step-naming label and a "Copy
// screen text" control.

export interface CrtProps {
  frame: Frame;
  // 1-based step number and total, for the aria-label and the copy fallback.
  step: number;
  totalSteps: number;
  // Playback state driving the cursor blink policy.
  cursorState?: CursorState;
  // CRT scale: 1, 1.5 or 2. The caller picks it from the layout.
  scale?: 1 | 1.5 | 2;
  reducedMotion?: boolean;
}

const CELL_W = 8;
const CELL_H = 16;
const COLS = 80;
const ROWS = 25;

export function Crt({
  frame,
  step,
  totalSteps,
  cursorState = "paused",
  scale = 1,
  reducedMotion = false,
}: CrtProps): React.JSX.Element {
  const textRef = useRef<HTMLDivElement>(null);

  const cursor = cursorGeometry(frame, cursorState, reducedMotion);

  const copyScreen = useCallback(() => {
    const text = screenText(frame);
    void navigator.clipboard?.writeText(text);
  }, [frame]);

  // Scanlines only at s >= 1.5 (design rule 6). Power-on and blink loops are the
  // only motion, both disabled under reduced motion by the cursor policy / CSS.
  const scanlines = scale >= 1.5;

  const gridStyle: React.CSSProperties = {
    // The glass holds an 80x25 grid at an 8x16 cell, scaled by `scale`.
    width: `${COLS * CELL_W * scale}px`,
    height: `${ROWS * CELL_H * scale}px`,
    fontSize: `${CELL_H * scale}px`,
    lineHeight: `${CELL_H * scale}px`,
  };

  return (
    <div className="crt" data-scanlines={scanlines ? "on" : "off"}>
      <div
        className="crt__glass"
        role="group"
        aria-roledescription="DOS screen"
        aria-label={`DOS screen, step ${step} of ${totalSteps}`}
      >
        <div className="crt__grid" style={gridStyle} ref={textRef}>
          {frame.rows.map((_rowText, rowIndex) => {
            const runs = attrRunsForRow(frame, rowIndex);
            return (
              <div className="crt__row" key={rowIndex}>
                {runs.map((run) => (
                  <span
                    key={run.startCol}
                    className="crt__run"
                    style={{
                      color: vgaColor(run.fg),
                      backgroundColor: vgaColor(run.bg),
                    }}
                  >
                    {run.text}
                  </span>
                ))}
              </div>
            );
          })}
          <span
            className="crt__cursor"
            data-blink={cursor.blink ? "on" : "off"}
            aria-hidden="true"
            style={{
              left: `${cursor.col * CELL_W * scale}px`,
              top: `${(cursor.row * CELL_H + CELL_H - 2) * scale}px`,
              width: `${CELL_W * scale}px`,
              height: `${2 * scale}px`,
              backgroundColor: cursor.color,
            }}
          />
        </div>
        <div className="crt__vignette" aria-hidden="true" />
      </div>
      <button type="button" className="crt__copy mono" onClick={copyScreen}>
        {replayCopy.copyScreen}
      </button>
    </div>
  );
}
