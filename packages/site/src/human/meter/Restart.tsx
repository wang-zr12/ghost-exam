import { useState } from "react";
import { claimQuestion, humanMode } from "../../copy.js";
import { canRestart, restartsRemaining } from "./restart.js";
import "./meter.css";

// The restart control (R7.5). Offers one restart to the frozen snapshot with
// nothing carried over, shows the number remaining, and confirms first. The
// parent performs the actual restore when `onRestart` fires.

export interface RestartProps {
  used: number;
  max?: number;
  onRestart: () => void;
  disabled?: boolean;
}

export function Restart({
  used,
  max = 1,
  onRestart,
  disabled = false,
}: RestartProps): React.JSX.Element {
  const [confirming, setConfirming] = useState(false);
  const left = restartsRemaining(used, max);
  const allowed = canRestart(used, max) && !disabled;

  if (confirming) {
    return (
      <div className="restart-confirm">
        <p className="restart-confirm__text">{humanMode.restartConfirm}</p>
        <div className="restart-confirm__actions">
          <button
            type="button"
            className="btn btn--secondary"
            disabled={!allowed}
            onClick={() => {
              setConfirming(false);
              onRestart();
            }}
          >
            {humanMode.restart(left)}
          </button>
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => setConfirming(false)}
          >
            {claimQuestion.cancel}
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      className="btn btn--secondary"
      disabled={!allowed}
      aria-disabled={!allowed}
      onClick={() => setConfirming(true)}
    >
      {humanMode.restart(left)}
    </button>
  );
}
