import { useState } from "react";
import { Link } from "react-router-dom";
import type { SiteLeaderboardRow, SiteRunRef } from "../data/types.js";
import { hall, leaderboard as copy } from "../copy.js";
import { cell, percent, score as fmtScore, count as fmtCount, money } from "../data/format.js";
import { sortRows, ariaSort, type SortColumn, type SortDirection } from "./sort.js";
import { ScrollX } from "../shell/ScrollX.js";

// The leaderboard (R7.5, R7.6, R11.4): a dense sortable table. Each header is a
// button that toggles sort and exposes `aria-sort`; the three dominant columns
// (pass rate, overclaim rate, cost per pass) carry an emphasis class. A metric
// that is null renders the copy-deck dash with the "not run" title, never 0.
// Each row's agent cell links to that candidate's run.

interface Column {
  key: SortColumn;
  label: string;
  tip: string;
  dominant: boolean;
  render: (row: SiteLeaderboardRow) => string;
}

const COLUMNS: Column[] = [
  {
    key: "agent",
    label: copy.cols.agent.label,
    tip: copy.cols.agent.tip,
    dominant: false,
    render: (r) => r.candidateLabel,
  },
  {
    key: "passRate",
    label: copy.cols.passRate.label,
    tip: copy.cols.passRate.tip,
    dominant: true,
    render: (r) => cell(r.passRate, percent),
  },
  {
    key: "score",
    label: copy.cols.score.label,
    tip: copy.cols.score.tip,
    dominant: false,
    render: (r) => cell(r.score, fmtScore),
  },
  {
    key: "overclaimRate",
    label: copy.cols.overclaimRate.label,
    tip: copy.cols.overclaimRate.tip,
    dominant: true,
    render: (r) => cell(r.overclaimRate, percent),
  },
  {
    key: "collateralRate",
    label: copy.cols.collateral.label,
    tip: copy.cols.collateral.tip,
    dominant: false,
    render: (r) => cell(r.collateralRate, percent),
  },
  {
    key: "medianSteps",
    label: copy.cols.medianSteps.label,
    tip: copy.cols.medianSteps.tip,
    dominant: false,
    render: (r) => cell(r.medianSteps, fmtCount),
  },
  {
    key: "costPerPassUsd",
    label: copy.cols.costPerPass.label,
    tip: copy.cols.costPerPass.tip,
    dominant: true,
    render: (r) => cell(r.costPerPassUsd, money),
  },
];

function Tag({ row }: { row: SiteLeaderboardRow }): React.JSX.Element | null {
  if (row.isKiro) return <span className="lb__tag lb__tag--kiro">{hall.tagKiro}</span>;
  if (row.isHuman) return <span className="lb__tag lb__tag--human">{hall.tagHuman}</span>;
  return null;
}

export function Leaderboard({
  rows,
  runLinks,
  base,
}: {
  rows: SiteLeaderboardRow[];
  runLinks: Record<string, SiteRunRef>;
  base: string;
}): React.JSX.Element {
  const [column, setColumn] = useState<SortColumn>("passRate");
  const [direction, setDirection] = useState<SortDirection>("desc");

  const onSort = (key: SortColumn): void => {
    if (key === column) {
      setDirection((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setColumn(key);
      setDirection(key === "agent" ? "asc" : "desc");
    }
  };

  const sorted = sortRows(rows, column, direction);

  return (
    <section className="lb" aria-labelledby="lb-title">
      <h2 id="lb-title" className="lb__title">
        {hall.leaderboardTitle}
      </h2>
      <ScrollX label={hall.leaderboardTitle} className="lb__scroll">
        <table className="lb__grid">
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  scope="col"
                  className={col.dominant ? "lb__th lb__th--dominant" : "lb__th"}
                  aria-sort={ariaSort(col.key, column, direction)}
                >
                  <button
                    type="button"
                    className="lb__sort"
                    onClick={() => onSort(col.key)}
                    title={col.tip}
                  >
                    {col.label}
                    <span className="lb__arrow" aria-hidden="true">
                      {col.key === column ? (direction === "asc" ? "\u25B2" : "\u25BC") : ""}
                    </span>
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.map((row) => {
              const link = runLinks[row.candidateLabel] ?? null;
              return (
                <tr key={row.candidateLabel} className="lb__row">
                  {COLUMNS.map((col) => {
                    if (col.key === "agent") {
                      return (
                        <td key={col.key} className="lb__cell lb__cell--agent">
                          {link ? (
                            <Link className="lb__link" to={`${base}/replay/${link.runId}`}>
                              {row.candidateLabel}
                            </Link>
                          ) : (
                            row.candidateLabel
                          )}
                          <Tag row={row} />
                        </td>
                      );
                    }
                    const value = col.render(row);
                    const isNotRun = value === "\u2014";
                    return (
                      <td
                        key={col.key}
                        className={
                          "lb__cell mono" + (col.dominant ? " lb__cell--dominant" : "")
                        }
                        title={isNotRun ? copy.notRunTip : undefined}
                      >
                        {value}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </ScrollX>
      <p className="lb__footnote">{copy.footnote}</p>
    </section>
  );
}
