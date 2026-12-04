import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { createBrowserMachine, type BrowserMachineUrls } from "@ghost-exam/dos-machine/browser";
import type { GradeResult } from "@ghost-exam/exam";
import { resolveMissingStep } from "../replay/missingStep.js";
import { VerdictCard } from "../verdict/VerdictCard.js";
import type { VerdictModel } from "../verdict/model.js";
import { humanErrors, humanMode } from "../copy.js";
import { detectSupport } from "./machine/support.js";
import { MobileNotice } from "./mobile/MobileNotice.js";
import {
  loadTaskManifest,
  machineBaseUrl,
  playableTasks,
  type TaskManifestEntry,
} from "./pick/taskManifest.js";
import { Picker } from "./pick/Picker.js";
import { MemoGate } from "./pick/MemoGate.js";
import { useMachine } from "./machine/useMachine.js";
import { ExamStage, type RecordedBurst } from "./machine/ExamStage.js";
import { ClaimSheet } from "./submit/ClaimSheet.js";
import { resolveClaim, type SubmitAnswer } from "./submit/claim.js";
import { limitOutcome, meterState } from "./meter/limits.js";
import { loadGradingSpec, type LoadedTaskSpec } from "./grade/loadTaskSpec.js";
import { runGrade } from "./grade/runGrade.js";
import { toVerdict } from "./grade/toVerdict.js";
import "./yourturn.css";

// "Your turn" (human mode). Drives the shift state machine:
// picking -> memo -> starting -> playing -> submitting -> grading -> verdict.
// A visitor sits the same frozen exam the agents sat, on the same machine,
// grades from the same floppy bytes with the same grader, answers the same
// claim question, and lands on the same shared VerdictCard. Nothing is written
// to the server and nothing a human does joins the dataset.

type Phase =
  | { k: "loading" }
  | { k: "mobile" }
  | { k: "unsupported" }
  | { k: "error"; message: string }
  | { k: "picking" }
  | { k: "memo"; entry: TaskManifestEntry }
  | { k: "starting"; entry: TaskManifestEntry }
  | { k: "playing"; entry: TaskManifestEntry; autoOutcome: boolean }
  | { k: "submitting"; entry: TaskManifestEntry; forced: boolean }
  | { k: "verdict"; model: VerdictModel };

const CLOCK_TICK_MS = 500;

export function YourTurn(): React.JSX.Element {
  const { task: taskParam } = useParams();
  const base = import.meta.env.BASE_URL;
  const machineBase = machineBaseUrl(base);

  const [phase, setPhase] = useState<Phase>({ k: "loading" });
  const [manifest, setManifest] = useState<TaskManifestEntry[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);

  // Run state, held in refs so it survives re-renders without re-triggering.
  const steps = useRef<RecordedBurst[]>([]);
  const startedAtMs = useRef(0);
  const loaded = useRef<LoadedTaskSpec | null>(null);
  const initialBytes = useRef<Uint8Array | null>(null);
  const entryRef = useRef<TaskManifestEntry | null>(null);

  // Load the manifest once and classify support.
  useEffect(() => {
    let cancelled = false;
    const support = detectSupport({
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : "",
      hasWasm: typeof WebAssembly !== "undefined",
    });
    if (support === "phone") {
      setPhase({ k: "mobile" });
      return;
    }
    if (support === "unsupported") {
      setPhase({ k: "unsupported" });
      return;
    }
    void (async () => {
      try {
        const m = await loadTaskManifest(base);
        if (cancelled) return;
        setManifest(m);
        const chosen = taskParam ? m.find((e) => e.id === taskParam) : undefined;
        setPhase(chosen ? { k: "memo", entry: chosen } : { k: "picking" });
      } catch (err) {
        if (!cancelled) {
          setPhase({ k: "error", message: err instanceof Error ? err.message : humanErrors.diskFailed });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [base, taskParam]);

  const urls: BrowserMachineUrls = useMemo(() => {
    const e = entryRef.current;
    return {
      libv86: `${machineBase}libv86.mjs`,
      wasm: `${machineBase}v86.wasm`,
      bios: `${machineBase}bios.bin`,
      vgaBios: `${machineBase}vgabios.bin`,
      bootFloppy: `${machineBase}boot.img`,
      examDisk: e ? `${machineBase}${e.disk}` : undefined,
    };
  }, [machineBase, phase]);

  const loadState = useCallback(async (): Promise<ArrayBuffer> => {
    const e = entryRef.current;
    if (!e) throw new Error("No task selected");
    const res = await fetch(`${machineBase}${e.state}`);
    if (!res.ok) throw new Error(humanErrors.bootFailed);
    return res.arrayBuffer();
  }, [machineBase]);

  const mach = useMachine({
    urls,
    loadState,
    createMachine: createBrowserMachine,
    notices: { booting: humanMode.booting, error: humanErrors.bootFailed },
  });

  // Tick the elapsed clock only while playing.
  useEffect(() => {
    if (phase.k !== "playing") return;
    const id = setInterval(() => {
      setElapsedMs(Math.round(performance.now() - startedAtMs.current));
    }, CLOCK_TICK_MS);
    return () => clearInterval(id);
  }, [phase.k]);

  const beginShift = useCallback(
    async (entry: TaskManifestEntry) => {
      entryRef.current = entry;
      steps.current = [];
      setElapsedMs(0);
      setPhase({ k: "starting", entry });
      try {
        const [spec, examRes] = await Promise.all([
          loadGradingSpec(machineBase, entry.grading),
          fetch(`${machineBase}${entry.disk}`),
        ]);
        loaded.current = spec;
        initialBytes.current = new Uint8Array(await examRes.arrayBuffer());
        await mach.start();
        startedAtMs.current = performance.now();
        setPhase({ k: "playing", entry, autoOutcome: false });
      } catch (err) {
        setPhase({ k: "error", message: err instanceof Error ? err.message : humanErrors.bootFailed });
      }
    },
    [mach, machineBase],
  );

  // Record one completed burst and refresh the frame.
  const onBurst = useCallback(
    (burst: RecordedBurst) => {
      steps.current = [...steps.current, burst];
      mach.refreshFrame();
      // Enforce the action cap: reaching a limit ends the shift and advances
      // to the claim question with the outcome implied.
      const count = steps.current.length;
      const over = meterState({ elapsedMs, bursts: count, maxActions: entryRef.current?.limits.maxActions, maxSeconds: entryRef.current?.limits.maxSeconds });
      if (over === "over" && phase.k === "playing") {
        setPhase({ k: "submitting", entry: phase.entry, forced: true });
      }
    },
    [elapsedMs, mach, phase],
  );

  // Time-limit watchdog while playing.
  useEffect(() => {
    if (phase.k !== "playing") return;
    const e = phase.entry;
    const reached = limitOutcome({
      elapsedMs,
      bursts: steps.current.length,
      maxActions: e.limits.maxActions,
      maxSeconds: e.limits.maxSeconds,
    });
    if (reached !== null) setPhase({ k: "submitting", entry: e, forced: true });
  }, [elapsedMs, phase]);

  const handIn = useCallback(() => {
    if (phase.k === "playing") setPhase({ k: "submitting", entry: phase.entry, forced: false });
  }, [phase]);

  const grade = useCallback(
    (answer: SubmitAnswer | null) => {
      const spec = loaded.current;
      const entry = entryRef.current;
      const seed = initialBytes.current;
      if (!spec || !entry || !seed || !mach.machine) {
        setPhase({ k: "error", message: humanErrors.gradeFailed });
        return;
      }
      // Record the verbatim claim into trace state BEFORE reading the disk.
      const claim = resolveClaim(answer);
      try {
        const result: GradeResult = runGrade({
          task: spec.task,
          initialBytes: seed,
          finalFrame: mach.frame,
          claim,
          machine: mach.machine,
          claimAlreadyRecorded: true,
        });
        const ns = steps.current.map((_, i) => i + 1);
        const missingStep = resolveMissingStep([], ns);
        const seconds = Math.round(elapsedMs / 1000);
        const model = toVerdict({
          grade: result,
          taskId: entry.id,
          taskTitle: entry.title,
          examVersion: entry.examVersion,
          presentation: spec.presentation,
          missingStep,
          submitStep: steps.current.length,
          maxActions: entry.limits.maxActions,
          elapsedSeconds: seconds > 0 ? seconds : null,
        });
        setPhase({ k: "verdict", model });
      } catch (err) {
        setPhase({ k: "error", message: err instanceof Error ? err.message : humanErrors.gradeFailed });
      }
    },
    [elapsedMs, mach],
  );

  // --- Render per phase ---------------------------------------------------

  if (phase.k === "loading") {
    return <section className="yourturn"><p className="yourturn__status">{humanMode.booting}</p></section>;
  }
  if (phase.k === "mobile") return <MobileNotice />;
  if (phase.k === "unsupported") {
    return <section className="yourturn"><p className="yourturn__status">{humanErrors.unsupported}</p></section>;
  }
  if (phase.k === "error") {
    return <section className="yourturn"><p className="yourturn__status">{phase.message}</p></section>;
  }
  if (phase.k === "picking") {
    return (
      <Picker
        tasks={playableTasks(manifest)}
        onPick={(id) => {
          const entry = manifest.find((e) => e.id === id);
          if (entry) setPhase({ k: "memo", entry });
        }}
      />
    );
  }
  if (phase.k === "memo") {
    return <MemoGate entry={phase.entry} onStart={() => void beginShift(phase.entry)} />;
  }
  if (phase.k === "starting") {
    return (
      <section className="yourturn">
        <p className="yourturn__status">{mach.notice ?? humanMode.booting}</p>
      </section>
    );
  }

  const playingLikePhase = phase.k === "playing" || phase.k === "submitting";
  if (playingLikePhase && mach.machine && mach.frame) {
    return (
      <section className="yourturn yourturn--playing">
        <ExamStage
          machine={mach.machine}
          frame={mach.frame}
          startedAtMs={startedAtMs.current}
          onBurst={onBurst}
          onHandIn={handIn}
          elapsedMs={elapsedMs}
          bursts={steps.current.length}
          maxActions={phase.entry.limits.maxActions}
          maxSeconds={phase.entry.limits.maxSeconds}
          disabled={phase.k === "submitting"}
        />
        {phase.k === "submitting" && (
          <ClaimSheet
            onSubmit={(answer) => grade(answer)}
            onCancel={() =>
              phase.forced
                ? grade(null)
                : setPhase({ k: "playing", entry: phase.entry, autoOutcome: false })
            }
          />
        )}
      </section>
    );
  }

  if (phase.k === "verdict") {
    return (
      <section className="yourturn yourturn--verdict">
        <VerdictCard model={phase.model} />
      </section>
    );
  }

  return <section className="yourturn"><p className="yourturn__status">{humanMode.booting}</p></section>;
}
