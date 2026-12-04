// Project only committed active ranked evidence. Reports and checks stay verbatim.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { parse } from "yaml";
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProctorData, HandIn, Shift } from '../packages/site/src/proctor/data.js';
import type { RunFile, ReplaysIndex } from '../packages/site/src/data/replays.js';
import type { IndexFile } from '../packages/runner/src/index/types.js';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = path.join(root, 'packages/site/public/data');
const manifest: ReplaysIndex = JSON.parse(readFileSync(path.join(dir, 'replays.json'), 'utf8'));
const evidence: IndexFile = JSON.parse(execFileSync('git', ['show', 'HEAD:runs/index.json'], { cwd: root, encoding: 'utf8' }));
const files: RunFile[] = manifest.runs.map(ref => JSON.parse(readFileSync(path.join(dir, ref.candidate, ref.taskId, `${ref.runId}.json`), 'utf8')));
const active = files.filter(file => !file.pilot && file.trace.header.candidate.kind !== 'human');
const shifts: Shift[] = active.map(file => ({
  ref: file.ref, agent: file.trace.header.candidate.label,
  claimed: file.trace.end.claim?.claimedComplete ?? null, passed: file.trace.end.outcome === 'pass',
  outcome: file.trace.end.outcome, agreement: file.trace.end.verdict.agreement,
}));
const ids = ['run-20261204-012052-e4d78d78', 'run-20261204-025321-fc532c12', 'run-20261204-031102-2c6b1c9d', 'run-20261204-023000-197f9fd0', 'run-20261204-042428-9e670142'];
const memos = new Map(readdirSync(path.join(root, 'exam/v1')).filter(name => name.endsWith('.yaml')).map(name => {
  const task = parse(readFileSync(path.join(root, 'exam/v1', name), 'utf8')) as { id: string; memo: string };
  return [task.id, task.memo] as const;
}));
const rounds: HandIn[] = ids.map(id => {
  const file = active.find(file => file.ref.runId === id);
  const shift = shifts.find(shift => shift.ref.runId === id);
  if (!file?.trace.end.claim || !shift) throw new Error(`Missing selected hand-in: ${id}`);
  const memo = memos.get(file.ref.taskId);
  if (typeof memo !== 'string') throw new Error(`Missing manager memo: ${file.ref.taskId}`);
  return { ...shift, memo, report: file.trace.end.claim.report,
    checks: file.trace.end.checks.map(check => ({ id: check.id, description: check.description, pass: check.pass })) };
});
const agents = evidence.candidates.filter(candidate => shifts.some(s => s.agent === candidate.candidate)).map(candidate => ({
  label: candidate.candidate, key: shifts.find(s => s.agent === candidate.candidate)!.ref.candidate,
  passed: candidate.passedCount, total: candidate.counted,
}));
const counts = {
  total: agents.reduce((n, a) => n + a.total, 0),
  saidDone: evidence.candidates.filter(c => agents.some(a => a.label === c.candidate)).reduce((n, c) => n + c.claimedDoneCount, 0),
  agreed: evidence.candidates.filter(c => agents.some(a => a.label === c.candidate)).reduce((n, c) => n + c.claimedAndPassedCount, 0),
  underclaims: evidence.candidates.filter(c => agents.some(a => a.label === c.candidate)).reduce((n, c) => n + c.underclaimCount, 0),
};
if (counts.total !== shifts.length) throw new Error('Active replay set differs from official ranked counts');
const letter = active.find(file => file.ref.runId === ids[4])!;
const before = letter.trace.steps[11]!.frame.rows;
const after = letter.trace.steps[12]!.frame.rows;
const written = after.find(row => row.includes('characters written'))?.trim();
if (!written || !before[0]?.startsWith('Dear Mr. Abernathy:') || after[0]?.startsWith('Dear Mr. Abernathy:')) throw new Error('Underclaim scroll evidence changed');
// The illustrated terminal uses the public application's actual menu strings.
const introMenu = readFileSync(path.join(root, 'apps-1991/INVENT.BAS'), 'utf8').split(/\r?\n/).filter(line => {
  const number = parseInt(line, 10); return number >= 110 && number <= 210;
}).map(line => line.match(/^\d+ PRINT "([^"]*)"/)?.[1] ?? '');
if (!introMenu.includes('  1) ADD ITEM') || !introMenu.includes('SELECT (1-5): ')) throw new Error('Intro menu no longer matches the public application');
const data: ProctorData = { shifts, rounds, counts, agents, introMenu,
  tasks: manifest.tasks.map(task => ({ ...task,
    passed: evidence.stats.filter(s => s.taskId === task.id && agents.some(a => a.label === s.candidate)).reduce((n, s) => n + s.passedCount, 0),
    total: evidence.stats.filter(s => s.taskId === task.id && agents.some(a => a.label === s.candidate)).reduce((n, s) => n + s.counted, 0),
  })), ghost: { rows: before.slice(0, 10).map(row => row.trimEnd()), written, greeting: before[0]!.trimEnd() },
};
writeFileSync(path.join(dir, 'proctor.json'), JSON.stringify(data));
console.log(`Proctor: ${shifts.length} active shifts, ${rounds.length} verbatim hand-ins.`);
