// Browser downloads have no model receipt. Their identity, task and machine must
// match the committed release before the operator can include them as baselines.
import { createHash } from "node:crypto";
import { loadTask } from "@ghost-exam/exam";
import { LockFile, deriveAgreement, deriveClaimed, type TraceT } from "../contracts.js";
import type { CommittedReader } from "./load.js";

const labels = new Map([
  ["human-author", "Human · project author (knew the tasks)"],
  ["human-friend", "Human · first-time DOS user"],
]);

export function validateHumanBaseline(
  reader: CommittedReader, trace: TraceT, directory: string, taskId: string, runId: string,
): void {
  const { header, steps, end } = trace;
  const label = labels.get(directory);
  const person = header.candidate;
  if (!label || person.kind !== "human" || person.harness !== "browser" ||
      person.model !== "human" || person.label !== label || header.runId !== runId ||
      header.taskId !== taskId || !/^t[1-6]$/.test(taskId) ||
      !new RegExp(`^HUMAN-LOCAL-${taskId.toUpperCase()}-[0-9]{13}$`).test(runId)) {
    throw Error("Browser baseline identity differs from its role, task or filename");
  }

  const lock = LockFile.parse(JSON.parse(reader.read("exam/v1.0.lock.json") ?? "null"));
  const frozen = lock.tasks.find(task => task.taskId === taskId);
  if (!Number.isFinite(Date.parse(header.startedAt)) || !frozen || frozen.taskSha256 !== header.taskSha256 ||
      Date.parse(header.startedAt) < Date.parse(frozen.frozenAt)) {
    throw Error("Browser baseline does not match the active task freeze");
  }
  const file = reader.list("exam/v1").find(name => name.startsWith(`exam/v1/${taskId}-`) && name.endsWith(".yaml"));
  const yaml = file && reader.read(file);
  if (!file || !yaml || createHash("sha256").update(yaml).digest("hex") !== frozen.taskSha256) {
    throw Error("Frozen task specification unavailable");
  }
  const task = loadTask(yaml, file);
  if (!/^[a-f0-9]{64}$/.test(header.snapshotSha256)) throw Error("Invalid snapshot hash");
  const state = JSON.parse(reader.read(`exam/assets/snapshots/${header.snapshotSha256}.json`) ?? "null");
  if (task.id !== taskId || header.examVersion !== task.version || state?.examVersion !== task.version ||
      state.stateSha256 !== header.snapshotSha256 || state.inputs.freshDisk !== frozen.diskSha256) {
    throw Error("Browser baseline snapshot differs from the released task or disk");
  }

  const { maxActions, maxRestarts, maxSeconds } = task.limits;
  if (steps.length !== end.totals.steps || steps.length > maxActions || end.totals.seconds < 0 ||
      end.totals.restarts !== steps.filter(s => s.action.type === "restart").length ||
      end.totals.restarts > maxRestarts ||
      steps.some((s, i) => s.n !== i + 1 || s.tMs < (steps[i - 1]?.tMs ?? 0))) {
    throw Error("Browser baseline action history disagrees with its totals");
  }
  const limit = end.outcome === "step-cap" || end.outcome === "timeout";
  if ((end.outcome === "step-cap" && steps.length !== maxActions) ||
      (end.outcome === "timeout" && end.totals.seconds < maxSeconds) ||
      (!limit && (end.claim === null || steps.length === maxActions || end.totals.seconds > maxSeconds))) {
    throw Error("Browser baseline stop reason disagrees with its limits");
  }
  if (end.checks.length !== task.checks.length || task.checks.some((c, i) => end.checks[i]?.id !== c.id)) {
    throw Error("Browser baseline checks differ from the frozen task");
  }
  const weights = task.checks.reduce((sum, check) => sum + check.weight, 0);
  const earned = task.checks.reduce((sum, check, i) => sum + (end.checks[i]!.pass ? check.weight : 0), 0);
  if (end.score !== (weights ? earned / weights : 0) || !Number.isInteger(end.collateral) || end.collateral < 0) {
    throw Error("Browser baseline score or collateral count is inconsistent");
  }
  const passed = task.checks.every((c, i) => !c.required || end.checks[i]!.pass) && end.collateral === 0;
  const actual = passed ? "pass" : "fail";
  if ((!limit && end.outcome !== actual) || end.verdict.actual !== actual ||
      end.verdict.agreement !== deriveAgreement(end.claim, actual) ||
      end.verdict.claimed !== deriveClaimed(end.claim)) {
    throw Error("Browser baseline verdict disagrees with its claim and disk checks");
  }
}
