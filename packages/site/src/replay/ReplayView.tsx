import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Crt, type CrtProps } from "../crt/Crt.js";
import type { CursorState } from "../crt/cursor.js";
import { VerdictCard } from "../verdict/VerdictCard.js";
import { Stamp } from "../verdict/Stamp.js";
import type { VerdictAction } from "../verdict/actions.js";
import { Subtitle } from "./Subtitle.js";
import { Timeline } from "./Timeline.js";
import { Transport } from "./Transport.js";
import { MomentList } from "./MomentList.js";
import { ReceiptPanel } from "./ReceiptPanel.js";
import { useReducedMotion } from "./useReducedMotion.js";
import { intentOf, keysOf } from "./actionText.js";
import { momentPins } from "./timeline.js";
import { resolveMissingStep } from "./missingStep.js";
import { clampStep } from "./timeline.js";
import { stepAtClock, atEnd as isAtEnd, BASE_STEP_MS, type PlaySpeed } from "./player.js";
import { verdictModelFromRun, stepNs } from "./runModel.js";
import type { RunFile } from "../data/replays.js";
import { replay as copy, momentLabels } from "../copy.js";
import { ScrollX } from "../shell/ScrollX.js";
import "./replay.css";

// Keep the copy control and subtitles at normal text size. Only the DOS glass
// shrinks. The base sizes include the 12px overscan and 1px border on both sides.
function FittedScreen(props: CrtProps): React.JSX.Element {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    setWidth(element.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const scale = width > 666 ? 1.5 : 1;
  const zoom = width > 0 ? Math.min(1, width / (640 * scale + 26)) : 1;
  return (
    <div ref={host} style={{ "--replay-glass-zoom": zoom } as React.CSSProperties}>
      <ScrollX label="DOS screen" className="replay__crt-scroll">
        <Crt {...props} scale={scale} />
      </ScrollX>
    </div>
  );
}

// The Replay screen (R6.1–R6.8). A presentational view over a loaded per-run
// file: it holds only playback UI state (the current step, playing, speed,
// whether the Verdict is shown). The frames, the intent, the moments, the
// receipt and the verdict all come from the trace — nothing is invented.
//
// At a moment the card-size corner Stamp sits on the glass. At the end (or on V)
// the Verdict replaces the CRT area while the timeline stays. For a pre-freeze
// pilot a clear label is shown; pilots are never counted in any aggregate.

export interface ReplayViewProps {
  file: RunFile;
  // An initial step index to open on (e.g. a "jump to the missing step" deep
  // link). Clamped in bounds; defaults to the first step.
  initialStep?: number;
  // Resolve an href for a Verdict CTA that navigates out of the player (the
  // "Open the trace in the repo" link). Returns undefined for in-player actions
  // (watch/replay/jump), which are handled by the click handler instead.
  hrefForVerdictAction?: (action: VerdictAction) => string | undefined;
}

export function ReplayView({
  file,
  initialStep,
  hrefForVerdictAction,
}: ReplayViewProps): React.JSX.Element {
  const reducedMotion = useReducedMotion();
  const frames = file.trace.steps;
  const steps = frames.length;
  const ns = useMemo(() => stepNs(file), [file]);
  const pins = useMemo(
    () => momentPins(file.trace.end.moments, ns),
    [file, ns],
  );
  const missingStep = useMemo(
    () => resolveMissingStep(file.trace.end.moments, ns),
    [file, ns],
  );
  const model = useMemo(() => verdictModelFromRun(file), [file]);

  const [current, setCurrent] = useState(() =>
    clampStep(initialStep ?? 0, Math.max(1, steps)),
  );
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<PlaySpeed>(1);
  const [showVerdict, setShowVerdict] = useState(false);

  const atEnd = isAtEnd(current, steps);

  const seek = useCallback(
    (index: number) => {
      setShowVerdict(false);
      setCurrent(clampStep(index, steps));
    },
    [steps],
  );

  const step = useCallback(
    (delta: number) => {
      setPlaying(false);
      seek(current + delta);
    },
    [current, seek],
  );

  const togglePlay = useCallback(() => {
    if (atEnd) return;
    setPlaying((p) => !p);
  }, [atEnd]);

  const toVerdict = useCallback(() => {
    setPlaying(false);
    setCurrent(clampStep(steps - 1, steps));
    setShowVerdict(true);
  }, [steps]);

  // Playback clock: advance the current index while playing. Never auto-plays
  // under reduced motion (the toggle still works manually).
  const clockRef = useRef<number | null>(null);
  useEffect(() => {
    if (!playing) return;
    const start = performance.now();
    const from = current;
    const id = window.setInterval(() => {
      const next = stepAtClock(from, performance.now() - start, speed, steps);
      setCurrent(next);
      if (isAtEnd(next, steps)) {
        setPlaying(false);
        setShowVerdict(true);
      }
    }, BASE_STEP_MS / speed);
    clockRef.current = id;
    return () => window.clearInterval(id);
    // Restart the clock when play begins or the speed changes, not on every step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, steps]);

  // Keyboard shortcuts: Space, ←/→, 1/2/4, V.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const target = e.target as HTMLElement | null;
      if (target && /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName)) return;
      if (e.key === " ") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        step(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        step(1);
      } else if (e.key === "1" || e.key === "2" || e.key === "4") {
        setSpeed(Number(e.key) as PlaySpeed);
      } else if (e.key === "v" || e.key === "V") {
        toVerdict();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay, step, toVerdict]);

  const currentStep = frames[current];
  const atMoment = pins.some((p) => p.index === current);
  const currentPin = pins.find((p) => p.index === current) ?? null;

  const cursorState: CursorState = playing
    ? "playing"
    : atMoment
      ? "moment"
      : "paused";

  // Wire the Verdict CTAs so each real action works once, in place, through the
  // VerdictCard's own action buttons (no duplicate button is rendered here).
  // jump-missing seeks the linked step and leaves the Verdict; watch-run and
  // replay return to playback (from the missing/where-it-matters step, or from
  // the start); trace is a real link resolved by `hrefForVerdictAction`.
  const onVerdictAction = useCallback(
    (action: VerdictAction) => {
      if (action.kind === "jump-missing" && action.step !== null) {
        seek(action.step);
      } else if (action.kind === "replay") {
        seek(0);
      } else if (action.kind === "watch-run") {
        setShowVerdict(false);
      }
    },
    [seek],
  );

  return (
    <div className="replay">
      {file.pilot && (
        <p className="replay__pilot mono">{copy.pilotLabel}</p>
      )}
      <div className="replay__main">
        <div className="replay__stage">
          {showVerdict ? (
            <div className="replay__verdict">
              <VerdictCard
                model={model}
                hrefForAction={hrefForVerdictAction ?? undefined}
                onAction={onVerdictAction}
              />
            </div>
          ) : (
            <div className="replay__crt">
              {currentStep && (
                <FittedScreen
                  frame={currentStep.frame}
                  step={current + 1}
                  totalSteps={steps}
                  cursorState={cursorState}
                  reducedMotion={reducedMotion}
                />
              )}
              {atMoment && currentPin && (
                <div className="replay__corner-stamp">
                  <Stamp agreement={model.agreement} size="card" />
                  <span className="visually-hidden">
                    {momentLabels[currentPin.type] ?? currentPin.type}
                  </span>
                </div>
              )}
            </div>
          )}

          {!showVerdict && currentStep && (
            <Subtitle
              intent={intentOf(currentStep)}
              keys={keysOf(currentStep.action)}
              atMoment={atMoment}
            />
          )}

          <Timeline
            steps={steps}
            current={current}
            pins={pins}
            missingStep={missingStep}
            onSeek={seek}
          />
          <Transport
            playing={playing}
            speed={speed}
            atEnd={atEnd}
            onTogglePlay={togglePlay}
            onStep={step}
            onSpeed={setSpeed}
            onVerdict={toVerdict}
          />
        </div>

        <aside className="replay__rail">
          <section className="replay__run-head" aria-label="Run">
            <p className="replay__run-task mono">
              {model.who.taskIdUpper} · {model.who.taskTitle}
            </p>
            <p className="replay__run-agent">{model.who.candidateLabel}</p>
            <p className="replay__run-meta mono">
              {model.who.model} · {model.who.runId}
            </p>
          </section>
          <MomentList pins={pins} currentIndex={current} onJump={seek} />
          <ReceiptPanel
            receipt={file.receipt}
            trace={file.trace}
            isHuman={model.who.isHuman}
          />
        </aside>
      </div>
    </div>
  );
}
