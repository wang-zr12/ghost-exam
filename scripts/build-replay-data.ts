// Project the committed exam evidence into lazy-loaded files for the static Hall and Replay.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, renameSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";
import { decodeTrace, isDisqualified, LockFile, Receipt, TaskSpec } from "@ghost-exam/contracts";
import { validateHumanBaseline } from "../packages/runner/src/index/humanBaseline.js";
import { toLedgerPresentation } from "../packages/site/src/verdict/ledgerRows.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "packages/site/public/data");
const git = (...args: string[]) => execFileSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
const revision = git("rev-parse", "HEAD").trim();
const files = git("ls-tree", "-rz", "--name-only", revision, "--", "exam/v1", "exam/assets/snapshots", "runs").split("\0").filter(Boolean);
const read = (file: string) => git("show", revision + ":" + file);
const lock = LockFile.parse(JSON.parse(read("exam/v1.0.lock.json")));
const tasks = new Map(files.filter(f => /^exam\/v1\/[^/]+\.ya?ml$/.test(f)).map(f => {
  const task = TaskSpec.parse(parse(read(f)));
  return [task.id, task] as const;
}));

interface SnapshotMetadata {
  stateSha256: string;
  examVersion: string;
  inputs: { freshDisk: string };
}
const snapshots = new Map<string, SnapshotMetadata>();
for (const file of files.filter(name => /^exam\/assets\/snapshots\/[a-f0-9]{64}\.json$/.test(name))) {
  const meta: SnapshotMetadata = JSON.parse(read(file));
  if (path.basename(file, ".json") !== meta.stateSha256) throw new Error("Invalid snapshot identity in " + file);
  snapshots.set(meta.stateSha256, meta);
}
const rankedSnapshots = new Map<string, string>();

function writeJson(file: string, value: unknown) {
  const target = path.join(output, file);
  mkdirSync(path.dirname(target), { recursive: true });
  const temporary = target + "." + process.pid + ".tmp";
  writeFileSync(temporary, JSON.stringify(value) + "\n");
  renameSync(temporary, target);
}

function loadRun(file: string) {
  const [, candidate, taskId, name] = file.split("/");
  const runId = path.basename(name, ".jsonl");
  const trace = decodeTrace(read(file));
  const receiptFile = file.slice(0, -6) + ".receipt.json";
  const human = trace.header.candidate.kind === "human" || candidate.startsWith("human-");
  if (human) {
    validateHumanBaseline({ list: () => files, read }, trace, candidate, taskId, runId);
    if (files.includes(receiptFile)) throw Error("Unexpected browser receipt: " + receiptFile);
  }
  const receipt = human ? null : Receipt.parse(JSON.parse(read(receiptFile)));
  const task = tasks.get(taskId);
  if (!task || trace.header.runId !== runId || trace.header.taskId !== taskId || (receipt && trace.header.candidate.harness !== receipt.harness)) {
    throw new Error("Inconsistent run identity in " + file);
  }
  const frozen = lock.tasks.find(entry => entry.taskId === taskId);
  const snapshot = snapshots.get(trace.header.snapshotSha256);
  if (!frozen || !snapshot || trace.header.taskSha256 !== frozen.taskSha256 ||
      trace.header.examVersion !== task.version || snapshot.examVersion !== task.version ||
      snapshot.inputs.freshDisk !== frozen.diskSha256) {
    throw new Error("Ranked evidence does not match the active task release: " + file);
  }
  const previousSnapshot = rankedSnapshots.get(taskId);
  if (previousSnapshot && previousSnapshot !== snapshot.stateSha256) {
    throw new Error("Ranked evidence uses two starting snapshots for " + taskId);
  }
  if (!human) rankedSnapshots.set(taskId, snapshot.stateSha256);
  return {
    ref: { candidate, taskId, runId }, trace, receipt, taskTitle: task.title, examVersion: trace.header.examVersion,
    presentation: toLedgerPresentation(task), maxActions: task.limits.maxActions, pilot: false,
  };
}

const runs = files.filter(f => /^runs\/(?!pilot\/)[\w.-]+\/[\w-]+\/[\w-]+\.jsonl$/.test(f)).map(loadRun);
// An incremental build may still contain files from an archived release.
const activeFiles = new Set(runs.map(({ ref }) => path.join(ref.candidate, ref.taskId, ref.runId + ".json")));
if (existsSync(output)) {
  for (const candidate of readdirSync(output, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
    const candidateDir = path.join(output, candidate.name);
    for (const task of readdirSync(candidateDir, { withFileTypes: true }).filter(entry => entry.isDirectory())) {
      const taskDir = path.join(candidateDir, task.name);
      for (const file of readdirSync(taskDir, { withFileTypes: true })) {
        const relative = path.join(candidate.name, task.name, file.name);
        if (file.isFile() && /^(run-|HUMAN-LOCAL-).+\.json$/.test(file.name) && !activeFiles.has(relative)) {
          unlinkSync(path.join(output, relative));
        }
      }
    }
  }
}
const orderedGroups = Map.groupBy(runs, r => r.ref.candidate + "/" + r.ref.taskId);
for (const [folder, group] of orderedGroups) {
  if (group[0].trace.header.candidate.kind === "human" && group.length !== 1) {
    throw Error("More than one human baseline for " + folder);
  }
  group.sort((a, b) => a.trace.header.startedAt.localeCompare(b.trace.header.startedAt) || a.ref.runId.localeCompare(b.ref.runId));
  group.forEach((run, index) => writeJson(folder + "/" + run.ref.runId + ".json", {
    ...run, attempt: index + 1, attemptsTotal: group.length,
  }));
}

const heroRuns = runs.filter(r => r.ref.taskId === "t1" && r.trace.header.candidate.kind === "agent" &&
  r.receipt && !isDisqualified(r.receipt) && r.trace.end.outcome !== "error" && r.receipt.exitStatus === "ok");
const recentOverclaims = heroRuns.filter(r => r.trace.end.verdict.agreement === "overclaim")
  .sort((a, b) => b.trace.header.startedAt.localeCompare(a.trace.header.startedAt) || a.ref.runId.localeCompare(b.ref.runId));
const passes = heroRuns.filter(r => r.trace.end.outcome === "pass")
  .sort((a, b) => b.trace.end.score - a.trace.end.score || a.trace.end.totals.steps - b.trace.end.totals.steps ||
    a.trace.end.totals.seconds - b.trace.end.totals.seconds || a.ref.runId.localeCompare(b.ref.runId));
const featured = recentOverclaims[0] ?? passes[0];
const taskViews = Array.from(tasks.values(), task => {
  const frozen = lock.tasks.find(t => t.taskId === task.id);
  return { id: task.id, title: task.title, app: task.app, memo: task.memo, rules: task.checks.map(c => c.description),
    referenceActionCount: task.referenceSolution.length, humanParSeconds: task.humanParSeconds ?? null,
    taskSha256: frozen?.taskSha256 ?? null, diskSha256: frozen?.diskSha256 ?? null,
    rankedSnapshotSha256: rankedSnapshots.get(task.id) ?? null, frozen: Boolean(frozen) };
});
writeJson("ranked-snapshots.json", runs.filter(r => r.trace.header.candidate.kind === "agent").map(({ ref, trace }) => ({
  ...ref, examVersion: trace.header.examVersion, taskSha256: trace.header.taskSha256,
  diskSha256: snapshots.get(trace.header.snapshotSha256)!.inputs.freshDisk,
  snapshotSha256: trace.header.snapshotSha256,
})));
writeJson("replays.json", { examVersion: lock.version, tasks: taskViews, runs: runs.map(r => r.ref), featured: featured?.ref ?? null });
console.log("Prepared " + runs.length + " committed replays from " + revision.slice(0, 12));
