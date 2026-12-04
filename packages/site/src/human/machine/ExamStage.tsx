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

// The exam stage (R5, R6, R7). It composes the shared CRT with capture wiring,
// the on-screen KeyStrip and the ExamMeter, plus "Hand in". Keyboard capture is
// click-to-type: Esc/Tab/F-keys go to DOS while the glass has focus. Each burst
// (a printable run flushed on the next named key, or a single named key) is one
// counted action and one recorded step; the parent stores the frame captured
// after the burst settles.
//
// A burst equals one Action. A printable-character run is accumulated and
// flushed as one `type` burst when a named key arrives, the glass loses focus,
// or Hand in is pressed, so a human's action count matches an agent's.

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
  const [captured, setCaptured] = useState(false);
  const [inputNotice, setInputNotice] = useState("");
  // The pending printable run, accumulated until a named key or focus change.
  const pendingText = useRef("");
  // A FIFO tail: every burst (type flush, key press, hand-in flush) chains onto
  // the previous one so they run strictly in order and each awaits the prior
  // burst's settle. Without this, overlapping async handlers race and the BIOS
  // 15-key buffer drops characters (R5, R7.2). Mirrors the MCP server, which
  // serializes one action at a time.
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

  const flushText = useCallback((): Promise<void> => {
    const text = pendingText.current;
    if (text.length === 0) return queueTail.current;
    pendingText.current = "";
    return enqueue(() =>
      recordBurst(burstToAction({ kind: "type", text }), () => machine.type(text)),
    );
  }, [enqueue, machine, recordBurst]);

  const pressKey = useCallback(
    (key: KeyName): Promise<void> => {
      if (disabled) return queueTail.current;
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
      if (disabled || !captured) return;
      const cap = captureKey({ key: event.key, altKey: event.altKey, ctrlKey: event.ctrlKey });
      if (cap.kind === "ignore") return;
      // Keep Esc/Tab/F-keys and every captured key from reaching the browser.
      event.preventDefault();
      if (cap.kind === "type") {
        pendingText.current += cap.text;
      } else {
        void pressKey(cap.key);
      }
    },
    [captured, disabled, pressKey],
  );

  const handIn = useCallback(() => {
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

      <div
        className="exam-stage__glass"
        data-captured={captured ? "on" : "off"}
        tabIndex={0}
        role="application"
        aria-label={humanMode.focusHint}
        onClick={() => setCaptured(true)}
        onFocus={() => setCaptured(true)}
        onBlur={() => {
          setCaptured(false);
          void flushText();
        }}
        onKeyDown={onKeyDown}
      >
        <Crt frame={frame} step={props.bursts} totalSteps={props.maxActions} scale={1.5} cursorState="live" />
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
