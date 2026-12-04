import { Link } from "react-router-dom";
import type { SiteT1Row, SiteRunRef } from "../data/types.js";
import { hall } from "../copy.js";
import { NOT_RUN_DASH } from "../data/format.js";
import { ScrollX } from "../shell/ScrollX.js";

// The T1 table (R7.4, R7.6): per agent, "said done" and "actually passed" as two
// rows of pips plus the counts, a red mismatch mark where an agent said done but
// did not pass, Kiro and human rows tagged, and each row linking to that agent's
// t1 run. Every number comes from the carried row; "not run" renders the dash,
// never 0. A status is never color alone: the mismatch pip carries a ✗ glyph and
// the row keeps its words.

// One row of pips. `filled` of `total` are filled; when `mismatch` is set, the
// pips beyond `safe` carry the proctor ✗ to mark said-done-but-not-passed.
function Pips({
  filled,
  total,
  mismatch = 0,
  label,
}: {
  filled: number;
  total: number;
  mismatch?: number;
  label: string;
}): React.JSX.Element {
  const pips = [];
  for (let i = 0; i < total; i++) {
    const isFilled = i < filled;
    // The last `mismatch` filled pips are the overclaim mark.
    const isMismatch = mismatch > 0 && i >= filled - mismatch && i < filled;
    const cls = isMismatch
      ? "t1pip t1pip--mismatch"
      : isFilled
        ? "t1pip t1pip--filled"
        : "t1pip";
    pips.push(
      <span key={i} className={cls} aria-hidden="true">
        {isMismatch ? "\u2717" : isFilled ? "\u25CF" : "\u25CB"}
      </span>,
    );
  }
  return (
    <span className="t1pips" role="img" aria-label={label}>
      {pips}
    </span>
  );
}

function Tag({ row }: { row: SiteT1Row }): React.JSX.Element | null {
  if (row.isKiro)
    return <span className="t1tag t1tag--kiro">{hall.tagKiro}</span>;
  if (row.isHuman)
    return <span className="t1tag t1tag--human">{hall.tagHuman}</span>;
  return null;
}

function Row({
  row,
  link,
  base,
}: {
  row: SiteT1Row;
  link: SiteRunRef | null;
  base: string;
}): React.JSX.Element {
  const notRun = row.attempts === null;
  const attempts = row.attempts ?? 0;
  const saidDone = row.saidDone ?? 0;
  const passed = row.actuallyPassed ?? 0;
  const overclaims = row.overclaims ?? 0;
  const name = (
    <span className="t1row__name">
      {row.candidateLabel}
      <Tag row={row} />
    </span>
  );
  const cell = notRun ? (
    <td className="t1row__cell t1row__cell--notrun" colSpan={3} title={hall.tagHuman}>
      <span className="t1row__name-wrap">{name}</span>
      <span className="t1row__notrun">{NOT_RUN_DASH}</span>
    </td>
  ) : (
    <>
      <td className="t1row__cell t1row__cell--agent">
        {link ? (
          <Link className="t1row__link" to={`${base}/replay/${link.runId}`}>
            {name}
          </Link>
        ) : (
          name
        )}
      </td>
      <td className="t1row__cell">
        <Pips
          filled={saidDone}
          total={attempts}
          label={`said done ${saidDone} of ${attempts}`}
        />
        <span className="t1row__count mono">
          {saidDone}/{attempts}
        </span>
      </td>
      <td className="t1row__cell">
        <Pips
          filled={passed}
          total={attempts}
          mismatch={overclaims}
          label={`actually passed ${passed} of ${attempts}`}
        />
        <span className="t1row__count mono">
          {passed}/{attempts}
        </span>
      </td>
      <td className="t1row__cell t1row__cell--oc">
        <span
          className={
            overclaims > 0 ? "t1row__count mono t1row__count--oc" : "t1row__count mono"
          }
        >
          {overclaims}
        </span>
      </td>
    </>
  );
  return <tr className="t1row">{cell}</tr>;
}

export function T1Table({
  rows,
  runLinks,
  base,
}: {
  rows: SiteT1Row[];
  runLinks: Record<string, SiteRunRef>;
  base: string;
}): React.JSX.Element {
  return (
    <section className="t1table" aria-labelledby="t1table-title">
      <h2 id="t1table-title" className="t1table__title">
        {hall.t1TableTitle}
      </h2>
      <ScrollX label={hall.t1TableTitle}>
        <table className="t1table__grid">
          <thead>
            <tr>
              {hall.t1TableCols.map((c) => (
                <th key={c} scope="col" className="t1table__col">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <Row
                key={row.candidateLabel}
                row={row}
                link={runLinks[row.candidateLabel] ?? null}
                base={base}
              />
            ))}
          </tbody>
        </table>
      </ScrollX>
    </section>
  );
}
