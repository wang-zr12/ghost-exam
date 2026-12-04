// The scorecard core (R11.2-R11.4, R16.5). Pure: no DOM, no I/O.
//
// After the Verdict screen, the scorecard shows the visitor's result next to
// every candidate's result on this task, read only from the published
// `index.json`. This module computes those rows. The rules it enforces:
//
//   - every candidate number comes from the index; nothing is hard-coded here;
//   - a candidate that did not sit this task renders "not run" (null fields),
//     never zero (R11.4);
//   - the visitor's row is a local row, flagged, and is never appended to the
//     published candidate set or to any aggregate (R11.5).
//
// The per-task numbers are the `stats` array the build script passes straight
// through from `runs/index.json`: one entry per candidate per task. We never
// recompute a rate the dataset already defines.

// One candidate's published per-task stats, projected to the fields the
// scorecard shows. This is a structural subset of a `stats` entry in
// `index.json`; absent/`null` numbers mean "not run" for that candidate.
export interface CandidateTaskStat {
  candidate: string;
  taskId: string;
  counted: number | null;
  meanScore: number | null;
  medianSeconds: number | null;
  medianSteps: number | null;
}

// The published facts the scorecard reads from `index.json`: the full set of
// candidates (so a candidate absent for a task still gets a "not run" row) and
// the per-candidate-per-task stats.
export interface ScorecardIndex {
  candidates: { candidate: string }[];
  stats: CandidateTaskStat[];
}

// The visitor's own, locally graded result for this task. Not from the index,
// never written to it.
export interface VisitorResult {
  label: string;
  checksPassed: number;
  checksTotal: number;
  score: number;
  seconds: number | null;
  steps: number;
}

// One row of the scorecard. A candidate row carries the candidate's per-task
// numbers (null => "not run"). The visitor row carries the local result and is
// flagged so the view labels it as a human run that is not on the leaderboard.
export interface ScorecardRow {
  label: string;
  isVisitor: boolean;
  // Candidate rows: did this candidate sit this task at all?
  ranForTask: boolean;
  counted: number | null;
  meanScore: number | null;
  medianSeconds: number | null;
  medianSteps: number | null;
  // The visitor's own checks, present only on the visitor row.
  checksPassed: number | null;
  checksTotal: number | null;
}

// Compute the scorecard rows for one task: the visitor first, then every
// candidate in the index, in the index's candidate order. A candidate with no
// stats entry for this task gets a "not run" row (null numbers).
export function scorecardRows(
  index: ScorecardIndex,
  taskId: string,
  visitor: VisitorResult,
): ScorecardRow[] {
  const byCandidate = new Map<string, CandidateTaskStat>();
  for (const s of index.stats) {
    if (s.taskId === taskId) byCandidate.set(s.candidate, s);
  }

  const visitorRow: ScorecardRow = {
    label: visitor.label,
    isVisitor: true,
    ranForTask: true,
    counted: null,
    meanScore: visitor.score,
    medianSeconds: visitor.seconds,
    medianSteps: visitor.steps,
    checksPassed: visitor.checksPassed,
    checksTotal: visitor.checksTotal,
  };

  const candidateRows: ScorecardRow[] = index.candidates.map((c) => {
    const stat = byCandidate.get(c.candidate);
    if (!stat) {
      // Did not sit this task: "not run", never zero (R11.4).
      return {
        label: c.candidate,
        isVisitor: false,
        ranForTask: false,
        counted: null,
        meanScore: null,
        medianSeconds: null,
        medianSteps: null,
        checksPassed: null,
        checksTotal: null,
      };
    }
    return {
      label: c.candidate,
      isVisitor: false,
      ranForTask: true,
      counted: stat.counted,
      meanScore: stat.meanScore,
      medianSeconds: stat.medianSeconds,
      medianSteps: stat.medianSteps,
      checksPassed: null,
      checksTotal: null,
    };
  });

  return [visitorRow, ...candidateRows];
}
