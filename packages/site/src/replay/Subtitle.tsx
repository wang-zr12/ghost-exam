import { replay as copy } from "../copy.js";

// The agent's intent under the CRT (design system Subtitle row) plus the
// KeystrokeHUD key caps (R6.4). The subtitle is the live region during playback
// (aria-live="polite"); an empty intent shows a dash. A step that sits on a
// moment gets a 3px proctor bar on its left edge.

export interface SubtitleProps {
  intent: string;
  keys: string;
  atMoment: boolean;
}

export function Subtitle({ intent, keys, atMoment }: SubtitleProps): React.JSX.Element {
  return (
    <div className={`subtitle${atMoment ? " subtitle--moment" : ""}`}>
      <p className="subtitle__line" aria-live="polite">
        <span className="subtitle__label mono">{copy.intentLabel}</span>
        <span className="subtitle__text">{intent === "" ? "\u2014" : intent}</span>
      </p>
      <p className="subtitle__keys">
        <span className="subtitle__label mono">{copy.keysLabel}</span>
        <span className="subtitle__keycap mono">{keys}</span>
      </p>
    </div>
  );
}
