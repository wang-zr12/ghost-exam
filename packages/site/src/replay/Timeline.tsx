import { momentLabels } from "../copy.js";
import type { MomentPin } from "./timeline.js";

// The Replay timeline (R6.3): one tick per step, a moment pin per moment with
// its short word, a playhead, and (for an overclaim run) a red dashed
// "missing step" marker. Keyboard: ←/→ step, Home/End to the ends. The track is
// a slider over step indices so assistive tech announces the current step.

export interface TimelineProps {
  steps: number;
  current: number;
  pins: MomentPin[];
  missingStep: number | null;
  onSeek: (index: number) => void;
}

export function Timeline({
  steps,
  current,
  pins,
  missingStep,
  onSeek,
}: TimelineProps): React.JSX.Element {
  const last = Math.max(0, steps - 1);
  const pct = (i: number): number => (last === 0 ? 0 : (i / last) * 100);

  return (
    <div className="timeline">
      <div
        className="timeline__track"
        role="slider"
        tabIndex={0}
        aria-label="Replay timeline"
        aria-valuemin={0}
        aria-valuemax={last}
        aria-valuenow={current}
        aria-valuetext={`Step ${current + 1} of ${steps}`}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") {
            e.preventDefault();
            onSeek(current - 1);
          } else if (e.key === "ArrowRight") {
            e.preventDefault();
            onSeek(current + 1);
          } else if (e.key === "Home") {
            e.preventDefault();
            onSeek(0);
          } else if (e.key === "End") {
            e.preventDefault();
            onSeek(last);
          }
        }}
      >
        <div className="timeline__fill" style={{ width: `${pct(current)}%` }} />
        {missingStep !== null && (
          <span
            className="timeline__missing"
            style={{ left: `${pct(missingStep)}%` }}
            title="missing step"
          >
            <span className="visually-hidden">missing step</span>
          </span>
        )}
        {pins.map((pin, i) => (
          <button
            key={`${pin.type}-${i}`}
            type="button"
            className="timeline__pin"
            style={{ left: `${pct(pin.index)}%` }}
            title={`${momentLabels[pin.type] ?? pin.type} — ${pin.line}`}
            onClick={() => onSeek(pin.index)}
          >
            <span className="timeline__pin-word mono">
              {momentLabels[pin.type] ?? pin.type}
            </span>
          </button>
        ))}
        <span className="timeline__playhead" style={{ left: `${pct(current)}%` }} />
      </div>
    </div>
  );
}
