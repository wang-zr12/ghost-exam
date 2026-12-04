import { momentLabels, replay as copy } from "../copy.js";
import type { MomentPin } from "./timeline.js";

// The right-rail list of the run's moments (design system MomentList row): each
// a stamp word, its step and the proctor line. The current moment (the one the
// playhead sits on) is highlighted. An empty list shows the copy-deck
// "no proctor notes" line (R6-adjacent empty state).

export interface MomentListProps {
  pins: MomentPin[];
  currentIndex: number;
  onJump: (index: number) => void;
}

export function MomentList({
  pins,
  currentIndex,
  onJump,
}: MomentListProps): React.JSX.Element {
  if (pins.length === 0) {
    return <p className="moment-list__empty">{copy.noMoments}</p>;
  }
  return (
    <ul className="moment-list">
      {pins.map((pin, i) => {
        const isCurrent = pin.index === currentIndex;
        return (
          <li key={`${pin.type}-${i}`}>
            <button
              type="button"
              className={`moment-list__item${isCurrent ? " is-current" : ""}`}
              onClick={() => onJump(pin.index)}
            >
              <span className="moment-list__word mono">
                {momentLabels[pin.type] ?? pin.type}
              </span>
              <span className="moment-list__step mono">step {pin.index + 1}</span>
              <span className="moment-list__line">{pin.line}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
