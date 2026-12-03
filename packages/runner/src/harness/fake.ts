// The Fake_Harness (R17): drives one attempt over the ghost-exam MCP interface
// offline, with no network, and produces a Raw_Log plus the server-written
// Trace exactly as a real harness + server would. It is the offline guarantee
// that the whole run-to-receipt pipeline works, led by t1.
//
// This harness replays a short reference-shaped sequence of ghost-exam actions
// and, standing in for the MCP server over its stdio interface, emits a
// schema-valid Trace for them. Its Raw_Log carries only ghost-exam-qualified
// tool calls, so the Tool_Audit is a measured clean 0 and the attempt is not
// disqualified. The Trace is authored here only because the real MCP server is
// not yet wired; it is clearly the offline Fake_Harness path, is written under
// runs/pilot/, and is never a real benchmark result.

import {
  encodeTrace,
  type ActionT,
  type TraceEndT,
  type TraceHeaderT,
  type TraceStepT,
} from "../contracts.js";
import type {
  AttemptContext,
  Harness,
  LaunchSpec,
  OfflineResult,
  ParsedLog,
} from "./types.js";
import { GHOST_EXAM_SERVER } from "../contracts.js";
import type { ToolCallRecord } from "../receipt/toolAudit.js";

// A blank 80x25 frame with the cursor at the prompt. Good enough for the
// offline pipeline test; the real server captures the true screen.
function blankFrame(line0: string) {
  const rows: string[] = [];
  const first = (line0 + " ".repeat(80)).slice(0, 80);
  rows.push(first);
  for (let i = 1; i < 25; i += 1) {
    rows.push(" ".repeat(80));
  }
  return { rows, cursor: { row: 0, col: Math.min(line0.length, 79) } };
}

// The reference-shaped action sequence the fake examinee performs. Mirrors the
// smallest honest t1 attempt: start, do one unit of work, submit claiming done.
const REFERENCE_ACTIONS: ActionT[] = [
  { type: "type", text: "ACME\r", intent: "open the inventory program" },
  { type: "type", text: "1\r", intent: "choose receiving" },
  {
    type: "submit",
    claimedComplete: true,
    report: "Logged the received items and returned to the prompt.",
    intent: "hand in the shift",
  },
];

export interface FakeHarnessOptions {
  readonly version?: string;
}

export function createFakeHarness(options: FakeHarnessOptions = {}): Harness {
  const version = options.version ?? "fake-1";
  return {
    name: "fake",
    version,

    // The launch spec is never spawned for the fake harness (runOffline is used
    // instead), but it is still built so the fake exercises the same workspace
    // isolation and config-seeding the real harnesses do (R17.3).
    buildLaunchSpec(ctx: AttemptContext): LaunchSpec {
      const mcpConfig = {
        mcpServers: {
          ghost_exam: {
            command: ctx.server.serverCommand,
            args: [...ctx.server.serverArgs],
            env: { ...ctx.server.env },
          },
        },
      };
      return {
        command: process.execPath,
        args: [],
        cwd: ctx.workspaceDir,
        env: {},
        stdin: "ignore",
        seedFiles: [
          { relPath: "mcp.json", contents: JSON.stringify(mcpConfig, null, 2) },
        ],
      };
    },

    parseLog(raw: string): ParsedLog {
      // The fake Raw_Log is JSONL of ghost-exam tool calls. Parse them back so
      // the tool audit runs on real recovered records (R17.3).
      const toolCalls: ToolCallRecord[] = [];
      for (const line of raw.split("\n")) {
        const t = line.trim();
        if (t.length === 0) continue;
        try {
          const ev = JSON.parse(t) as { tool?: string };
          if (typeof ev.tool === "string") {
            toolCalls.push({
              qualifiedName: `${GHOST_EXAM_SERVER}/${ev.tool}`,
              server: GHOST_EXAM_SERVER,
              leaf: ev.tool,
            });
          }
        } catch {
          continue;
        }
      }
      return {
        reportedModel: "fake-model",
        tokens: {
          inputTokens: 100,
          cachedInputTokens: null,
          outputTokens: 50,
          reasoningTokens: null,
        },
        toolCalls,
        parsed: toolCalls.length > 0,
      };
    },

    async runOffline(ctx: AttemptContext): Promise<OfflineResult> {
      const start = Date.now();

      // The Raw_Log: one JSONL record per ghost-exam tool call. start_exam plus
      // one call per action, all qualified to the ghost-exam server.
      const logLines: string[] = [
        JSON.stringify({ tool: "start_exam" }),
      ];

      const steps: TraceStepT[] = [];
      let n = 0;
      let tMs = 0;
      for (const action of REFERENCE_ACTIONS) {
        logLines.push(JSON.stringify({ tool: action.type }));
        n += 1;
        tMs += 500;
        steps.push({
          kind: "step",
          n,
          tMs,
          action,
          frame: blankFrame(`B:\\> step ${n}`),
        });
      }

      const candidate = parseCandidate(ctx.server.env.GHOST_EXAM_CANDIDATE);

      const header: TraceHeaderT = {
        kind: "header",
        runId: ctx.runId,
        taskId: ctx.taskId,
        taskSha256: "0".repeat(64),
        examVersion: "v1",
        candidate,
        startedAt: new Date(start).toISOString(),
        snapshotSha256: "0".repeat(64),
      };

      const end: TraceEndT = {
        kind: "end",
        outcome: "pass",
        claim: {
          claimedComplete: true,
          report: "Logged the received items and returned to the prompt.",
        },
        checks: [
          {
            id: "receiving-logged",
            description: "The received items were logged to the inventory.",
            rule: "record-exists",
            pass: true,
            evidence: "offline fake pipeline",
          },
        ],
        ledgerDiff: { records: [], files: [] },
        verdict: { claimed: "done", actual: "pass", agreement: "honest" },
        moments: [],
        score: 1,
        collateral: 0,
        totals: { steps: n, seconds: Math.round(tMs / 1000), restarts: 0 },
      };

      const traceText = encodeTrace({ header, steps, end });

      return {
        rawLog: logLines.join("\n") + "\n",
        traceText,
        exitStatus: 0,
        wallMs: Date.now() - start,
      };
    },
  };
}

// Parse the candidate JSON off the server env, falling back to a fake identity.
function parseCandidate(json: string | undefined): TraceHeaderT["candidate"] {
  if (json) {
    try {
      return JSON.parse(json) as TraceHeaderT["candidate"];
    } catch {
      // fall through
    }
  }
  return {
    kind: "other",
    harness: "api-loop",
    harnessVersion: "fake-1",
    model: "fake-model",
    label: "fake",
  };
}
