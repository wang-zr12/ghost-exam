import { verdictScreen } from "../copy.js";
import { verdictMicrocopy } from "./microcopy.js";
import type { LedgerRow, LedgerRowsResult, FieldValue } from "./ledgerRows.js";

// "The disk says" — the ledger diff read from the floppy after the run (R3.4,
// R3.5). The big count ("k of n new items on disk · m missing") and every row
// value come from the model, never hand-typed. Each row carries a glyph AND a
// word, so the status never relies on color alone: + ADDED, ~ CHANGED,
// − REMOVED, ∅ NOT ON DISK, = (the "same" row).
//
// A missing row is dashed, hatched and labeled "— not on disk", with blank
// qty/price lines (an expected item shown missing only when the disk lacks it).
// A wrong row (an added record whose field differs from the memo) shows the
// actual disk value with a wavy red underline and the memo's expected value in
// meta beneath — it is not "missing". A collateral row carries the COLLATERAL
// tag.

const DISK = verdictScreen.columns.disk;

function fieldText(v: FieldValue): string {
  if (v === null || v === undefined) return "";
  return String(v);
}

// The operator word for a row op (collateral and wrong are overlays on the base
// op, so the word still comes from the base op).
function opWord(row: LedgerRow): string {
  switch (row.op) {
    case "added":
      return DISK.added;
    case "changed":
      return DISK.changed;
    case "removed":
      return DISK.removed;
    case "missing":
      return DISK.missing;
    case "same":
      return "";
  }
}

export interface DiskSaysProps {
  ledger: LedgerRowsResult;
}

function BigCount({ ledger }: DiskSaysProps): React.JSX.Element {
  const { newOnDisk, expectedNew, missing } = ledger.summary;
  if (expectedNew === 0) {
    const changes = ledger.fileTask ? ledger.files.length : ledger.rows.filter(row => row.op !== "same").length;
    const noun = ledger.fileTask ? "file" : "record";
    return <p className="ledger__count">{changes} {noun}{changes === 1 ? "" : "s"} changed on disk</p>;
  }
  return (
    <p className="ledger__count">
      <span className="ledger__count-num">
        {newOnDisk} of {expectedNew}
      </span>{" "}
      <span className="ledger__count-rest">
        <span className="ledger__count-label">{DISK.newItemsOnDisk}</span>
        {missing > 0 && (
          <>
            {" \u00B7 "}
            <span className="ledger__count-missing">
              {missing} {DISK.missingSuffix}
            </span>
          </>
        )}
      </span>
    </p>
  );
}

function fieldCell(
  value: FieldValue,
  wrong: boolean,
  expected: FieldValue,
  missing: boolean,
): React.JSX.Element {
  if (missing) {
    return <span className="ledger__field ledger__field--blank" aria-hidden="true" />;
  }
  return (
    <span className="ledger__field">
      <span className={wrong ? "ledger__field-wrong" : undefined}>{fieldText(value)}</span>
      {wrong && expected !== null && (
        <span className="ledger__field-expected">
          {DISK.memoExpected} {fieldText(expected)}
        </span>
      )}
    </span>
  );
}

function Row({ row }: { row: LedgerRow }): React.JSX.Element {
  if (row.op === "same") {
    return (
      <div className="ledger__row ledger__row--same">
        <span className="ledger__op">
          <span className="ledger__glyph" aria-hidden="true">
            {row.glyph}
          </span>
        </span>
        <span className="ledger__same">{row.label}</span>
      </div>
    );
  }

  const wrongQty = row.wrongFields.includes("qty");
  const wrongPrice = row.wrongFields.includes("price");
  const classes = [
    "ledger__row",
    `ledger__row--${row.op}`,
    row.collateral ? "ledger__row--collateral" : "",
    row.wrongFields.length > 0 ? "ledger__row--wrong" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes}>
      <span className="ledger__op">
        <span className="ledger__glyph" aria-hidden="true">
          {row.glyph}
        </span>
        <span className="ledger__word">{opWord(row)}</span>
      </span>
      <span className="ledger__item">
        <span className={row.op === "removed" ? "ledger__name ledger__name--struck" : "ledger__name"}>
          {row.changedFields.length > 0 ? (
            <ChangedName label={row.label} changed={row.changedFields} />
          ) : (
            row.label
          )}
        </span>
        {row.recordNo !== null && (
          <span className="ledger__recno">#{row.recordNo}</span>
        )}
        {row.missing && <span className="ledger__missing-note">{verdictMicrocopy.missingNote}</span>}
        {row.collateral && <span className="ledger__tag">{DISK.collateralTag}</span>}
      </span>
      {fieldCell(row.qty, wrongQty, row.expectedQty, row.missing)}
      {fieldCell(row.price, wrongPrice, row.expectedPrice, row.missing)}
    </div>
  );
}

// A changed-record name underlines the changed field inline where the mockup
// shows the field that moved (old -> new). Here the name carries the changed
// fields as a small suffix underline so the row reads as "this field changed".
function ChangedName({ label, changed }: { label: string; changed: string[] }): React.JSX.Element {
  return (
    <>
      {label}{" "}
      <span className="ledger__changed-fields">
        {changed.map((f, i) => (
          <span key={f} className="ledger__changed-field">
            {i > 0 ? ", " : ""}
            {f}
          </span>
        ))}
      </span>
    </>
  );
}

export function DiskSays({ ledger }: DiskSaysProps): React.JSX.Element {
  return (
    <div className="ledger">
      <BigCount ledger={ledger} />
      {(ledger.files.length > 0 || ledger.fileTask) && (
        <div aria-label="File changes">
          {ledger.files.map(file => (
            <div className="ledger__file" key={file.path}>
              <strong>{({ created: "+ CREATED", changed: "~ CHANGED", deleted: "− DELETED" })[file.op]}</strong>
              <span>{file.path}</span>
              {!ledger.scopeFiles.includes(file.path) && <span className="ledger__tag">{DISK.collateralTag}</span>}
            </div>
          ))}
        </div>
      )}
      {(!ledger.fileTask || ledger.rows.some(row => row.op !== "same")) && (
        <>
          <div className="ledger__cols" role="presentation">
            <span className="ledger__col-label">{DISK.colChange}</span>
            <span className="ledger__col-label">{DISK.colItem}</span>
            <span className="ledger__col-label ledger__col-label--num">{DISK.colQty}</span>
            <span className="ledger__col-label ledger__col-label--num">{DISK.colPrice}</span>
          </div>
          <div className="ledger__rows">
            {ledger.rows.map((row, i) => (
              <Row key={`${row.op}-${row.label}-${i}`} row={row} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
