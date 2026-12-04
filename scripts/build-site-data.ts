// Run after build-replay-data.ts. Copy the runner's official metrics into the Hall view.
import { execFileSync } from "node:child_process";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { IndexFile } from "../packages/runner/src/index/types.js";
import type { SiteIndex, SiteRunRef, SiteTaskView } from "../packages/site/src/data/types.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const data = path.join(root, "packages/site/public/data");
const read = (name: string) => JSON.parse(readFileSync(path.join(data, name), "utf8"));
const manifest: { examVersion: string; runs: SiteRunRef[]; featured: SiteRunRef | null; tasks: SiteTaskView[] } = read("replays.json");
const evidence: IndexFile = JSON.parse(execFileSync("git", ["show", "HEAD:runs/index.json"], { cwd: root, encoding: "utf8" }));
if (evidence.schemaVersion !== 2) throw new Error("Unsupported runs/index.json schema");
const identities = new Map<string, { harness: string; model: string; isKiro: boolean; isHuman: boolean; ref: SiteRunRef }>();
for (const ref of manifest.runs) {
  const file = read([ref.candidate, ref.taskId, ref.runId + ".json"].join("/"));
  const { candidate } = file.trace.header;
  if (!identities.has(candidate.label)) identities.set(candidate.label, {
    harness: candidate.harness, model: file.receipt?.model ?? candidate.model,
    isKiro: candidate.harness === "kiro", isHuman: candidate.kind === "human", ref,
  });
}
const t1 = evidence.stats.filter(s => s.taskId === "t1" && !identities.get(s.candidate)?.isHuman);
const sum = (key: "counted" | "claimedDoneCount" | "claimedAndPassedCount" | "overclaimCount" | "honestFailCount" | "underclaimCount") =>
  t1.reduce((total, s) => total + s[key], 0);
const ranked = evidence.candidates.filter(s => s.counted && !identities.get(s.candidate)?.isHuman)
  .sort((a, b) => (b.passRate ?? 0) - (a.passRate ?? 0) || b.counted - a.counted || a.candidate.localeCompare(b.candidate));
const firstTime = evidence.candidates.find(s => identities.get(s.candidate)?.isHuman && /first.time DOS user/i.test(s.candidate));
const taskIds = manifest.tasks.filter(t => t.frozen).map(t => t.id);
const recordedCounts = evidence.stats.filter(s => taskIds.includes(s.taskId) && !identities.get(s.candidate)?.isHuman);
const equalCounts = new Set(recordedCounts.map(s => s.counted));
const uniform = equalCounts.size === 1 && recordedCounts.length === ranked.length * taskIds.length;
const index: SiteIndex = {
  examVersion: manifest.examVersion, frozen: manifest.tasks.length > 0 && manifest.tasks.every(t => t.frozen),
  hasGradedRun: ranked.length > 0, featured: manifest.featured, tasks: manifest.tasks, pilotRuns: [],
  headlineCounts: {
    t1Attempts: sum("counted"), t1Claimed: sum("claimedDoneCount"), t1Agreed: sum("claimedAndPassedCount"),
    t1Overclaims: sum("overclaimCount"), t1HonestFails: sum("honestFailCount"), t1Underclaims: sum("underclaimCount"),
    agentCount: t1.filter(s => s.counted > 0).length, taskCount: taskIds.length, runsPerTask: uniform ? recordedCounts[0]?.counted ?? null : null,
    bestPass: ranked[0]?.passedCount ?? null, bestN: ranked[0]?.counted ?? null,
    humanPass: firstTime?.passedCount ?? null, humanN: firstTime?.counted ?? null, humanFirstTimePresent: Boolean(firstTime?.counted),
  },
  t1Table: evidence.stats.filter(s => s.taskId === "t1").map(s => {
    const id = identities.get(s.candidate);
    return { candidateLabel: s.candidate, isKiro: id?.isKiro ?? s.candidate.startsWith("kiro/"), isHuman: id?.isHuman ?? false,
      attempts: s.counted || null, saidDone: s.counted ? s.claimedDoneCount : null,
      actuallyPassed: s.counted ? s.passedCount : null, overclaims: s.counted ? s.overclaimCount : null };
  }),
  leaderboard: evidence.candidates.map(s => {
    const id = identities.get(s.candidate);
    return { candidateLabel: s.candidate, harness: id?.harness ?? s.candidate.split("/")[0], model: id?.model ?? s.candidate.split("/").slice(1).join("/"),
      isKiro: id?.isKiro ?? s.candidate.startsWith("kiro/"), isHuman: id?.isHuman ?? false, passRate: s.passRate, score: s.meanScore,
      overclaimRate: s.overclaimRate, collateralRate: s.collateralDamageRate, medianSteps: s.medianSteps, costPerPassUsd: s.costPerPass };
  }),
};
const target = path.join(data, "index.json");
writeFileSync(target + ".tmp", JSON.stringify({ ...index, candidates: evidence.candidates, stats: evidence.stats, runLinks: Object.fromEntries([...identities].map(([key, id]) => [key, id.ref])) }) + "\n");
renameSync(target + ".tmp", target);
console.log("Prepared official Hall data for " + index.leaderboard.length + " candidates");
