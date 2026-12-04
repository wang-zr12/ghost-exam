import type { ScorecardRow } from "./scorecard.js";
import { scorecard as copy } from "../../copy.js";
import {
  cell,
  score as fmtScore,
  count as fmtCount,
  duration,
  NOT_RUN_DASH,
} from "../../data/format.js";
import { ScrollX } from "../../shell/ScrollX.js";
import "./scorecard.css";

// The post-verdict scorecard (R11.1-R11.5, R16.5). A dense table: the visitor's
// own row first, flagged as a local human run that is not on the leaderboard,
// then every candidate's result on this task, read only from the published
// index. Every number is formatted from the pure `ScorecardRow` values; a
// candidate that did not sit the task shows the copy-deck dash, never 0.

function checksText(row: ScorecardRow): string {
  if (row.checksPassed === null || row.checksTotal === null) return NOT_RUN_DASH;
  return `${row.checksPassed}/${row.checksTotal}`;
}

export function Scorecard({
  rows,
  taskTitle,
}: {
  rows: ScorecardRow[];
  taskTitle: string;
}): React.JSX.Element {
  return (
    <section className="sc" aria-labelledby="sc-title">
      <h2 id="sc-title" className="sc__title">
        {copy.title}
      </h2>
      <p className="sc__sub">{copy.vsModels(taskTitle)}</p>
      <ScrollX label={copy.vsModels(taskTitle)} className="sc__scroll">
        <table className="sc__grid">
          <thead>
            <tr>
              <th scope="col" className="sc__th">
                {copy.cols.agent}
              </th>
              <th scope="col" className="sc__th">
                {copy.cols.checks}
              </th>
              <th scope="col" className="sc__th">
                {copy.cols.score}
              </th>
              <th scope="col" className="sc__th">
                {copy.cols.time}
              </th>
              <th scope="col" className="sc__th">
                {copy.cols.actions}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={row.isVisitor ? "__visitor__" : `${row.label}-${i}`}
                className={row.isVisitor ? "sc__row sc__row--visitor" : "sc__row"}
              >
                <td className="sc__cell sc__cell--agent">
                  <span className="sc__name">{row.label}</span>
                  {row.isVisitor && (
                    <span className="sc__note">{copy.localRunNote}</span>
                  )}
                </td>
                <td className="sc__cell mono">{checksText(row)}</td>
                <td className="sc__cell mono">{cell(row.meanScore, fmtScore)}</td>
                <td className="sc__cell mono">{cell(row.medianSeconds, duration)}</td>
                <td className="sc__cell mono">{cell(row.medianSteps, fmtCount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollX>
    </section>
  );
}
