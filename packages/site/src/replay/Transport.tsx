import { replay as copy } from "../copy.js";
import type { PlaySpeed } from "./player.js";

// Replay transport (R6.2): play/pause, step back/forward, speed 1x/2x/4x, and a
// jump to the Verdict. The keyboard shortcuts (Space, ←/→, 1/2/4, V) are wired
// on the Replay route; this component renders the controls and reports intent.

export interface TransportProps {
  playing: boolean;
  speed: PlaySpeed;
  atEnd: boolean;
  onTogglePlay: () => void;
  onStep: (delta: number) => void;
  onSpeed: (speed: PlaySpeed) => void;
  onVerdict: () => void;
}

const SPEEDS: PlaySpeed[] = [1, 2, 4];

export function Transport({
  playing,
  speed,
  atEnd,
  onTogglePlay,
  onStep,
  onSpeed,
  onVerdict,
}: TransportProps): React.JSX.Element {
  return (
    <div className="transport">
      <button
        type="button"
        className="btn btn--secondary"
        onClick={() => onStep(-1)}
        aria-label={copy.stepBack}
      >
        {"\u25C0\u2016"}
      </button>
      <button
        type="button"
        className="btn btn--secondary transport__play"
        onClick={onTogglePlay}
        aria-label={playing ? copy.pause : copy.play}
        aria-disabled={atEnd ? "true" : undefined}
        disabled={atEnd}
      >
        {playing ? "\u2016" : "\u25B6"}
      </button>
      <button
        type="button"
        className="btn btn--secondary"
        onClick={() => onStep(1)}
        aria-label={copy.stepForward}
      >
        {"\u2016\u25B6"}
      </button>
      <div className="transport__speed" role="group" aria-label={copy.speed}>
        {SPEEDS.map((s) => (
          <button
            key={s}
            type="button"
            className={`transport__speed-btn mono${s === speed ? " is-active" : ""}`}
            aria-pressed={s === speed}
            onClick={() => onSpeed(s)}
          >
            {s}×
          </button>
        ))}
      </div>
      <button
        type="button"
        className="btn btn--secondary transport__verdict"
        onClick={onVerdict}
        aria-label={copy.jumpToEndAria}
      >
        {copy.jumpToEnd}
      </button>
    </div>
  );
}
