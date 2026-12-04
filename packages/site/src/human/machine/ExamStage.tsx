import { useCallback, useEffect, useRef, useState } from "react";
import type { BrowserMachine } from "@ghost-exam/dos-machine/browser";
import type { KeyName } from "@ghost-exam/contracts";
import type { Action } from "@ghost-exam/contracts";
import type { Frame } from "../../data/types.js";
import { Crt } from "../../crt/Crt.js";
import { KeyStrip } from "../input/KeyStrip.js";
import { Restart } from "../meter/Restart.js";
import type { LimitOutcome } from "../meter/limits.js";
import { ExamMeter } from "../meter/ExamMeter.js";
import { captureKey } from "../input/capture.js";
import { burstToAction } from "../input/bursts.js";
import { humanMode } from "../../copy.js";
import { toContractFrame } from "../crt/toFrame.js";
import "./stage.css";

// Delivery and accounting are separate. Each printable key reaches DOS on the
// ordered, paced queue immediately. A completed typing run is recorded once,
// when a named key, blur or hand-in closes it. Live screen reads never add steps.
const LIVE_KEY_INTERVAL_MS = 120;
export const DOS_INPUT_HELP = "Click the screen, then type the command from the memo (for example INVENT, then Enter). Use English keyboard input; a Chinese/Japanese IME will not reach DOS.";

export interface RecordedBurst {
  action: Action;
  frame: Frame;
  tMs: number;
}

export interface ExamStageProps {
  machine: BrowserMachine;
  frame: Frame;
  /** Start time (performance.now) of the shift, for tMs on each step. */
  startedAtMs: number;
  /** Called once per completed burst with its Action and settled frame. */
  onBurst: (burst: RecordedBurst) => void;
  /** Called when the visitor hands in. */
  onHandIn: () => void;
  currentLimit: () => LimitOutcome | null;
  restarts: number;
  maxRestarts: number;
  restore: () => Promise<void>;
  onError: () => void;
  elapsedMs: number;
  bursts: number;
  maxActions: number;
  maxSeconds: number;
  /** Disabled once the shift is over (limit reached or submitting). */
  disabled?: boolean;
}

export function ExamStage(props: ExamStageProps): React.JSX.Element {
  const { machine, frame, startedAtMs, onBurst, onHandIn, disabled = false } = props;
  const [imeNotice, setImeNotice] = useState(0);
  const composing = useRef(false);
  const glassRef = useRef<HTMLDivElement>(null);
  const [screenZoom, setScreenZoom] = useState(1);
  const [liveFrame, setLiveFrame] = useState(frame);
  const submissionQueued = useRef(false);
  const [captured, setCaptured] = useState(false);
  const [inputNotice, setInputNotice] = useState("");
  // Only successfully delivered characters join the open accounting run.
  const pendingText = useRef("");
  // Delivery, trace boundaries and named keys share one FIFO.
  const queueTail = useRef<Promise<void>>(Promise.resolve());

  const enqueue = useCallback((job: () => Promise<void>): Promise<void> => {
    const next = queueTail.current.then(job, job);
    // Swallow rejections on the tail so one failed burst doesn't poison the
    // chain; the job itself may still surface its own error.
    queueTail.current = next.catch(() => {});
    return next;
  }, []);

  const now = useCallback(
    () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
    [],
  );

  const recordBurst = useCallback(
    async (action: Action, send: () => Promise<void>) => {
      if (props.currentLimit() !== null) {
        onHandIn();
        return;
      }
      try {
        await send();
      } catch (error) {
        if (action.type === "type" && error instanceof RangeError) {
          setInputNotice(error.message);
          return;
        }
        throw error;
      }
      if (action.type === "type") setInputNotice("");
      const settled = await machine.settle();
      onBurst({ action, frame: toContractFrame(settled), tMs: Math.round(now() - startedAtMs) });
      if (props.currentLimit() !== null) onHandIn();
    },
    [machine, now, onBurst, onHandIn, props.currentLimit, startedAtMs],
  );

  useEffect(() => {
    if (!glassRef.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScreenZoom(Math.min(1, entry.contentRect.width / 986));
    });
    observer.observe(glassRef.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { setLiveFrame(frame); }, [frame]);
  useEffect(() => {
    if (!disabled) submissionQueued.current = false;
  }, [disabled]);
  useEffect(() => {
    if (disabled) return;
    const timer = setInterval(() => setLiveFrame(toContractFrame(machine.screen())), 60);
    return () => clearInterval(timer);
  }, [disabled, machine]);

  const flushText = useCallback((): Promise<void> => enqueue(async () => {
    const text = pendingText.current;
    pendingText.current = "";
    if (!text) return;
    // These characters already reached DOS. Record them even if time expired
    // while they were in flight; never send them a second time at the boundary.
    const settled = await machine.settle();
    onBurst({ action: burstToAction({ kind: "type", text }), frame: toContractFrame(settled), tMs: Math.round(now() - startedAtMs) });
    if (props.currentLimit() !== null) onHandIn();
  }), [enqueue, machine, now, onBurst, onHandIn, props.currentLimit, startedAtMs]);

  const deliverCharacter = useCallback((text: string): void => {
    void enqueue(async () => {
      if (props.currentLimit() !== null) return;
      const start = now();
      try {
        await machine.type(text);
        pendingText.current += text;
        setInputNotice("");
      } catch (error) {
        if (error instanceof RangeError) { setInputNotice(error.message); return; }
        throw error;
      }
      // Editor delivery already paces scan-code edges. Console delivery also
      // needs a minimum interval so held keys cannot overflow the BIOS buffer.
      const remaining = LIVE_KEY_INTERVAL_MS - (now() - start);
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
      setLiveFrame(toContractFrame(machine.screen()));
    }).catch(props.onError);
  }, [enqueue, machine, now, props.currentLimit, props.onError]);

  const pressKey = useCallback(
    (key: KeyName): Promise<void> => {
      if (disabled || submissionQueued.current) return queueTail.current;
      // A key press flushes any pending text first, then presses, both on the
      // same ordered queue so the sequence reaches DOS exactly as typed.
      void flushText();
      return enqueue(() =>
        recordBurst(burstToAction({ kind: "key", key }), () => machine.press(key)),
      );
    },
    [disabled, enqueue, flushText, machine, recordBurst],
  );

  const onKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      if (disabled || submissionQueued.current || !captured) return;
      if (composing.current || event.nativeEvent.isComposing || event.key === "Process" || event.nativeEvent.keyCode === 229) {
        if (!composing.current) setImeNotice(n => n + 1);
        event.preventDefault();
        return;
      }
      const cap = captureKey({ key: event.key, altKey: event.altKey, ctrlKey: event.ctrlKey });
      if (cap.kind === "ignore") return;
      // Keep Esc/Tab/F-keys and every captured key from reaching the browser.
      event.preventDefault();
      if (cap.kind === "type") {
        deliverCharacter(cap.text);
      } else {
        void pressKey(cap.key);
      }
    },
    [captured, deliverCharacter, disabled, pressKey],
  );

  const handIn = useCallback(() => {
    if (submissionQueued.current) return;
    submissionQueued.current = true;
    // Hand in waits for the pending text and every queued burst to settle, so
    // the graded disk reflects everything the visitor typed.
    void flushText();
    void enqueue(async () => {
      onHandIn();
    });
  }, [enqueue, flushText, onHandIn]);

  // Wait for in-flight DOS input to settle before presenting the claim sheet.
  useEffect(() => {
    if (!disabled && props.elapsedMs >= props.maxSeconds * 1000) handIn();
  }, [disabled, handIn, props.elapsedMs, props.maxSeconds]);

  const restarting = useRef(false);
  const restart = () => {
    if (disabled || restarting.current || props.restarts >= props.maxRestarts) return;
    restarting.current = true;
    void flushText();
    void enqueue(() => recordBurst({ type: "restart", intent: "Restore the starting machine" }, props.restore))
      .catch(props.onError)
      .finally(() => { restarting.current = false; });
  };

  return (
    <div className="exam-stage">
      <div className="exam-stage__bar">
        <ExamMeter
          elapsedMs={props.elapsedMs}
          bursts={props.bursts}
          maxActions={props.maxActions}
          maxSeconds={props.maxSeconds}
        />
        <Restart used={props.restarts} max={props.maxRestarts} onRestart={restart} disabled={disabled} />
        <button type="button" className="btn btn--primary" onClick={handIn} disabled={disabled}>
          {humanMode.handIn}
        </button>
      </div>

      <p className={`exam-stage__input-help${imeNotice ? " exam-stage__input-help--ime" : ""}`} key={imeNotice} role={imeNotice ? "alert" : undefined}>{DOS_INPUT_HELP}</p>
      <div
        ref={glassRef}
        className="exam-stage__glass"
        data-captured={captured ? "on" : "off"}
        tabIndex={0}
        role="application"
        aria-label={humanMode.focusHint}
        onClick={() => setCaptured(true)}
        onFocus={() => setCaptured(true)}
        onBlur={() => {
          setCaptured(false);
          composing.current = false;
          void flushText();
        }}
        onKeyDown={onKeyDown}
        onCompositionStart={() => { composing.current = true; setImeNotice(n => n + 1); }}
        onCompositionEnd={() => { composing.current = false; }}
      >
        <div className="exam-stage__screen" style={{ zoom: screenZoom }}>
        <Crt frame={liveFrame} step={props.bursts} totalSteps={props.maxActions} scale={1.5} cursorState="live" />
        </div>
        {captured ? (
          <span className="exam-stage__chip mono">{humanMode.keyboardCaptured}</span>
        ) : (
          <span className="exam-stage__chip exam-stage__chip--hint mono">{humanMode.focusHint}</span>
        )}
      </div>

      {inputNotice && <p role="status">{inputNotice}</p>}
      <KeyStrip onPress={(key) => void pressKey(key)} disabled={disabled} />
    </div>
  );
}
