import { useCallback, useRef, useState } from "react";
import type { BrowserMachine } from "@ghost-exam/dos-machine/browser";
import type { KeyName } from "@ghost-exam/contracts";
import type { Action } from "@ghost-exam/contracts";
import type { Frame } from "../../data/types.js";
import { Crt } from "../../crt/Crt.js";
import { KeyStrip } from "../input/KeyStrip.js";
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
  // The pending printable run, accumulated until a named key or focus change.
  const pendingText = useRef("");

  const now = useCallback(
    () => (typeof performance !== "undefined" ? performance.now() : Date.now()),
    [],
  );

  const recordBurst = useCallback(
    async (action: Action, send: () => Promise<void>) => {
      await send();
      const settled = await machine.settle();
      onBurst({ action, frame: toContractFrame(settled), tMs: Math.round(now() - startedAtMs) });
    },
    [machine, now, onBurst, startedAtMs],
  );

  const flushText = useCallback(async () => {
    const text = pendingText.current;
    if (text.length === 0) return;
    pendingText.current = "";
    await recordBurst(burstToAction({ kind: "type", text }), () => machine.type(text));
  }, [machine, recordBurst]);

  const pressKey = useCallback(
    async (key: KeyName) => {
      if (disabled) return;
      await flushText();
      await recordBurst(burstToAction({ kind: "key", key }), () => machine.press(key));
    },
    [disabled, flushText, machine, recordBurst],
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
    void flushText().then(onHandIn);
  }, [flushText, onHandIn]);

  return (
    <div className="exam-stage">
      <div className="exam-stage__bar">
        <ExamMeter
          elapsedMs={props.elapsedMs}
          bursts={props.bursts}
          maxActions={props.maxActions}
          maxSeconds={props.maxSeconds}
        />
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

      <KeyStrip onPress={(key) => void pressKey(key)} disabled={disabled} />
    </div>
  );
}
