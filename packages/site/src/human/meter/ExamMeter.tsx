import {
  MAX_ACTIONS,
  MAX_SECONDS,
  formatClock,
  meterState,
  type MeterState,
} from "./limits.js";
import "./meter.css";

// The exam meter (R7.1, R7.3). Renders `mm:ss / 10:00` and `n / 40 actions`
// from the limits state, taking the proctor-red warning text near a limit. The
// over state is handled by the parent (it ends the shift and advances to the
// claim question); here the meter only reflects the state.

export interface ExamMeterProps {
  elapsedMs: number;
  bursts: number;
  maxActions?: number;
  maxSeconds?: number;
}

export function ExamMeter({
  elapsedMs,
  bursts,
  maxActions = MAX_ACTIONS,
  maxSeconds = MAX_SECONDS,
}: ExamMeterProps): React.JSX.Element {
  const state: MeterState = meterState({ elapsedMs, bursts, maxActions, maxSeconds });
  const seconds = Math.floor(Math.max(0, elapsedMs) / 1000);
  return (
    <div className="exam-meter mono" data-state={state} role="status" aria-live="polite">
      <span className="exam-meter__time">
        {formatClock(seconds)} / {formatClock(maxSeconds)}
      </span>
      <span className="exam-meter__sep" aria-hidden="true">
        {"\u00B7"}
      </span>
      <span className="exam-meter__actions">
        {Math.min(bursts, maxActions)} / {maxActions} actions
      </span>
    </div>
  );
}
