import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { createBrowserMachine, type BrowserMachineUrls } from "@ghost-exam/dos-machine/browser";
import type { GradeResult } from "@ghost-exam/exam";
import { resolveMissingStep } from "../replay/missingStep.js";
import { VerdictCard } from "../verdict/VerdictCard.js";
import type { VerdictModel } from "../verdict/model.js";
import { humanErrors, humanMode, cta, stamps } from "../copy.js";
import { detectSupport } from "./machine/support.js";
import { MobileNotice } from "./mobile/MobileNotice.js";
import {
  loadTaskManifest,
  machineBaseUrl,
  playableTasks,
  type TaskManifestEntry,
} from "./pick/taskManifest.js";
import { Picker } from "./pick/Picker.js";
import { ShiftMemo } from "./pick/ShiftMemo.js";
import { MemoGate } from "./pick/MemoGate.js";
import { useMachine } from "./machine/useMachine.js";
import { ExamStage, type RecordedBurst } from "./machine/ExamStage.js";
import { HumanShare } from "./score/HumanShare.js";
import { ClaimSheet } from "./submit/ClaimSheet.js";
import { resolveClaim, type SubmitAnswer } from "./submit/claim.js";
import { limitOutcome, type LimitOutcome } from "./meter/limits.js";
import { loadGradingSpec, type LoadedTaskSpec } from "./grade/loadTaskSpec.js";
import { runGrade } from "./grade/runGrade.js";
import { toVerdict } from "./grade/toVerdict.js";
import { applyLimitReason } from "./grade/limitReason.js";
import { assembleHumanTrace } from "./trace/assembleHumanTrace.js";
import { resolveBaselineLabel } from "./trace/baseline.js";
import { downloadTrace } from "./trace/download.js";
import { LocalReplay } from "./trace/LocalReplay.js";
import { Scorecard } from "./score/Scorecard.js";
import { scorecardRows, type ScorecardRow, type VisitorResult } from "./score/scorecard.js";
import { loadScorecardIndex } from "./score/loadStats.js";
import type { Trace } from "@ghost-exam/contracts";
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
  | { k: "playing"; entry: TaskManifestEntry }
  | { k: "submitting"; entry: TaskManifestEntry; limit: LimitOutcome | null }
  | { k: "verdict"; model: VerdictModel; result: VerdictResult }
  | { k: "replay"; result: VerdictResult; initialStep?: number };

/** The assembled human run and its presentation, shared by verdict + replay. */
interface VerdictResult {
  trace: Trace;
  presentation: LoadedTaskSpec["presentation"];
  taskTitle: string;
  examVersion: string;
  maxActions: number | null;
  missingStep: number | null;
  // The visitor's own local result for the scorecard (R11.1): read from the
  // grade and the run state, never from the published dataset.
  scorecard: VisitorResult & { taskId: string };
}

const CLOCK_TICK_MS = 500;

export function YourTurn(): React.JSX.Element {
  const { task: taskParam } = useParams();
  const [searchParams] = useSearchParams();
  const base = import.meta.env.BASE_URL;
  const machineBase = machineBaseUrl(base);

  // Bind the authorized baseline label (if any) once, at mount: a genuine
  // baseline run passes ?baseline=author|friend; anything else stays generic.
  const candidateLabel = useMemo(
    () => resolveBaselineLabel(searchParams.get("baseline")),
    // Resolve once from the initial query; the label is fixed for the run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const [phase, setPhase] = useState<Phase>({ k: "loading" });
  const [manifest, setManifest] = useState<TaskManifestEntry[]>([]);
  const [elapsedMs, setElapsedMs] = useState(0);
  // The computed scorecard rows for the verdict screen (R11.1-R11.5). Null until
  // the published stats load; absent/failed load falls back to the visitor-only
  // row so a human still sees their own result.
  const [scoreRows, setScoreRows] = useState<ScorecardRow[] | null>(null);

  // Run state, held in refs so it survives re-renders without re-triggering.
  const steps = useRef<RecordedBurst[]>([]);
  // Monotonic clock origin (performance.now) for elapsed time — immune to wall
  // clock jumps. Separately, the actual wall-clock start (Date.now) for the
  // trace header's startedAt, so the recorded ISO timestamp is a real date and
  // not an offset from page load (which rendered as January 1970).
  const startedAtMs = useRef(0);
  const wallStartMs = useRef(0);
  const restarts = useRef(0);
  const grading = useRef(false);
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
    const e = "entry" in phase ? phase.entry : entryRef.current;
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
      loaded.current = null;
      restarts.current = 0;
      grading.current = false;
      setElapsedMs(0);
      setPhase({ k: "starting", entry });
      try {
        // Only the initial B: bytes are fetched at start; the grading spec is
        // fetched later, inside the submit handler, strictly after the claim is
        // captured (R8.5, R16.2). Fetching it eagerly here would read grader
        // material before a claim exists.
        const examRes = await fetch(`${machineBase}${entry.disk}`);
        if (!examRes.ok) throw new Error(humanErrors.diskFailed);
        initialBytes.current = new Uint8Array(await examRes.arrayBuffer());
        await mach.start();
        startedAtMs.current = performance.now();
        wallStartMs.current = Date.now();
        setPhase({ k: "playing", entry });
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
      if (burst.action.type === "restart") restarts.current += 1;
    },
    [mach],
  );

  const currentLimit = useCallback(() => limitOutcome({
    elapsedMs: performance.now() - startedAtMs.current,
    bursts: steps.current.length,
    maxActions: entryRef.current?.limits.maxActions,
    maxSeconds: entryRef.current?.limits.maxSeconds,
  }), []);

  // Load the published candidate stats once a verdict exists and compute the
  // scorecard rows (R11.2, R11.3). The visitor's own row always renders; the
  // candidate rows come from the committed index, and a failed load leaves the
  // visitor-only row rather than a fabricated one.
  useEffect(() => {
    if (phase.k !== "verdict") {
      setScoreRows(null);
      return;
    }
    const visitor: VisitorResult = {
      label: phase.result.scorecard.label,
      checksPassed: phase.result.scorecard.checksPassed,
      checksTotal: phase.result.scorecard.checksTotal,
      score: phase.result.scorecard.score,
      seconds: phase.result.scorecard.seconds,
      steps: phase.result.scorecard.steps,
    };
    const taskId = phase.result.scorecard.taskId;
    let cancelled = false;
    // Start with the visitor-only row so the scorecard always shows the human.
    setScoreRows([
      ...scorecardRows({ candidates: [], stats: [] }, taskId, visitor),
    ]);
    void (async () => {
      try {
        const index = await loadScorecardIndex(base);
        if (cancelled) return;
        setScoreRows(scorecardRows(index, taskId, visitor));
      } catch {
        // Keep the visitor-only row; never invent a candidate number.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase.k]);

  const handIn = useCallback(() => {
    const entry = entryRef.current;
    if (!entry) return;
    const elapsed = Math.round(performance.now() - startedAtMs.current);
    const limit = currentLimit();
    setElapsedMs(elapsed);
    setPhase((previous) => previous.k === "playing" ? { k: "submitting", entry, limit } : previous);
  }, [currentLimit]);

  const grade = useCallback(
    async (answer: SubmitAnswer | null, limit: LimitOutcome | null) => {
      const entry = entryRef.current;
      const seed = initialBytes.current;
      if (!entry || !seed || !mach.machine) {
        setPhase({ k: "error", message: humanErrors.gradeFailed });
        return;
      }
      // Record the verbatim claim into trace state BEFORE anything reads grader
      // material or the disk (R8.5, R16.2). The grading spec is fetched only
      // now, after the claim exists.
      if (grading.current) return;
      grading.current = true;
      const claim = resolveClaim(answer);
      try {
        const spec = loaded.current ?? (await loadGradingSpec(machineBase, entry.grading));
        loaded.current = spec;
        const graded: GradeResult = runGrade({
          task: spec.task,
          initialBytes: seed,
          finalFrame: mach.frame,
          claim,
          machine: mach.machine,
          claimAlreadyRecorded: true,
        });
        const result = applyLimitReason(graded, limit);
        const ns = steps.current.map((_, i) => i + 1);
        const seconds = Math.round(elapsedMs / 1000);
        const runId = `HUMAN-LOCAL-${entry.id.toUpperCase()}-${Date.now()}`;
        const trace = assembleHumanTrace({
          identity: {
            runId,
            taskId: entry.id,
            taskSha256: entry.taskSha256,
            examVersion: entry.examVersion,
            snapshotSha256: entry.snapshotSha256,
            startedAt: new Date(wallStartMs.current || Date.now()).toISOString(),
          },
          steps: steps.current.map((s) => ({ action: s.action, frame: s.frame, tMs: s.tMs })),
          grade: result,
          seconds: seconds > 0 ? seconds : 0,
          restarts: restarts.current,
          candidateLabel,
        });
        const missingStep = resolveMissingStep(trace.end.moments, ns);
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
        setPhase({
          k: "verdict",
          model,
          result: {
            trace,
            presentation: spec.presentation,
            taskTitle: entry.title,
            examVersion: entry.examVersion,
            maxActions: entry.limits.maxActions,
            missingStep,
            scorecard: {
              taskId: entry.id,
              label: model.who.candidateLabel,
              checksPassed: result.checks.filter((c) => c.pass).length,
              checksTotal: result.checks.length,
              score: result.score,
              seconds: seconds > 0 ? seconds : null,
              steps: steps.current.length,
            },
          },
        });
      } catch (err) {
        setPhase({ k: "error", message: err instanceof Error ? err.message : humanErrors.gradeFailed });
      }
    },
    [candidateLabel, elapsedMs, mach, machineBase],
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
      <section className="yourturn yourturn--playing">
        <div className="exam-workspace">
          <ShiftMemo entry={phase.entry} />
          <p className="yourturn__status" role="status">{mach.notice ?? humanMode.booting}</p>
        </div>
      </section>
    );
  }

  const playingLikePhase = phase.k === "playing" || phase.k === "submitting";
  if (playingLikePhase && mach.machine && mach.frame) {
    return (
      <section className="yourturn yourturn--playing">
        <div className="exam-workspace">
        <ShiftMemo entry={phase.entry} />
        <ExamStage
          machine={mach.machine}
          frame={mach.frame}
          startedAtMs={startedAtMs.current}
          onBurst={onBurst}
          onHandIn={handIn}
          currentLimit={currentLimit}
          restarts={restarts.current}
          maxRestarts={phase.entry.limits.maxRestarts}
          restore={async () => { await mach.machine!.restore(await loadState()); }}
          onError={() => setPhase({ k: "error", message: humanErrors.bootFailed })}
          elapsedMs={elapsedMs}
          bursts={steps.current.length}
          maxActions={phase.entry.limits.maxActions}
          maxSeconds={phase.entry.limits.maxSeconds}
          disabled={phase.k === "submitting"}
        />
        </div>
        {phase.k === "submitting" && (
          <ClaimSheet
            onSubmit={(answer) => void grade(answer, phase.limit)}
            onCancel={() => {
              if (phase.limit !== null) {
                void grade(null, phase.limit);
              } else {
                setPhase({ k: "playing", entry: phase.entry });
              }
            }}
          />
        )}
      </section>
    );
  }

  if (phase.k === "verdict") {
    const r = phase.result;
    return (
      <section className="yourturn yourturn--verdict">
        <VerdictCard model={phase.model} />
        <HumanShare
          verdict={stamps.verdict[phase.model.agreement].word}
          outcome={phase.model.tally.word}
          steps={r.trace.end.totals.steps}
          url={`/exam/${r.trace.header.taskId}`}
        />
        {scoreRows && <Scorecard rows={scoreRows} taskTitle={r.taskTitle} />}
        <div className="yourturn__after">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={() => setPhase({ k: "replay", result: r })}
          >
            {cta.watchRun}
          </button>
          {r.missingStep !== null && (
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setPhase({ k: "replay", result: r, initialStep: r.missingStep ?? 0 })}
            >
              {cta.jumpMissing}
            </button>
          )}
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => downloadTrace(r.trace)}
          >
            {cta.downloadTrace}
          </button>
        </div>
      </section>
    );
  }

  if (phase.k === "replay") {
    const r = phase.result;
    return (
      <section className="yourturn yourturn--replay">
        <LocalReplay
          trace={r.trace}
          presentation={r.presentation}
          taskTitle={r.taskTitle}
          examVersion={r.examVersion}
          maxActions={r.maxActions}
          initialStep={phase.initialStep}
        />
        <div className="yourturn__after">
          <button
            type="button"
            className="btn btn--primary"
            onClick={() => downloadTrace(r.trace)}
          >
            {cta.downloadTrace}
          </button>
        </div>
      </section>
    );
  }

  return <section className="yourturn"><p className="yourturn__status">{humanMode.booting}</p></section>;
}
