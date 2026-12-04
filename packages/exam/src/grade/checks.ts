// The per-kind check evaluators (R5.3, R5.4, R5.5, R5.6, R4.5).
//
// Each `CheckKind` has one pure evaluator here. Data checks read INVENT.DAT and
// other files from the exam disk via the injected FAT12 reader and the existing
// codec, never from the final frame (R5.4). `screen-at-prompt` is the ONLY check
// that reads the final frame (R5.5). The no-duplicate rule is realized inside
// `record-exists` through `expectCount` (default 1), so no new CheckKind is
// added (R4.5, R13.4). Every result carries its id, the task's plain-English
// `description` as the `rule`, a boolean `pass`, and an `evidence` line from the
// builders in evidence.ts (R5.6). Pure and isomorphic: no I/O, no Node built-in
// (R13.1, R13.2, R13.3). An unknown kind throws an actionable error (R13.5).

import type { CheckKind, Frame, TaskSpec } from "@ghost-exam/contracts";
import type { ReadImage } from "../fat12-api.js";
import { parseInvent, type Record } from "../invent-dat.js";
import { centsToPrice } from "../seed.js";
import { readParams } from "../task/params.js";
import { evaluateUnchangedExcept } from "./collateral.js";
import * as ev from "./evidence.js";

type Check = TaskSpec["checks"][number];

/** A graded check result: the contracts Check_Result shape, aliased locally. */
export interface CheckResult {
  id: string;
  description: string;
  /** The plain-English rule shown in the Verdict's "The rule" column. */
  rule: string;
  pass: boolean;
  /** What the disk (or final frame) actually showed. */
  evidence: string;
}

/** The inputs to a single check evaluator. */
export interface EvaluateCheckInput {
  check: Check;
  /** The initial B: image bytes (needed by `unchanged-except`). */
  initialBytes: Uint8Array;
  /** The exam B: image bytes: the ground truth for every data check. */
  examBytes: Uint8Array;
  /** The final captured frame, or null when none was captured. */
  finalFrame: Frame | null;
  /** The injected FAT12 reader (the shared @ghost-exam/fat12 `readImage`). */
  readImage: ReadImage;
}

const INVENT_PATH = "INVENT.DAT";

/** Read INVENT.DAT records from an image; an absent file reads as no records. */
function readInventory(bytes: Uint8Array, readImage: ReadImage): Record[] {
  const file = readImage(bytes).files.find((f) => f.path === INVENT_PATH);
  return file ? parseInvent(file.bytes) : [];
}

/** Read one named file's bytes from an image, or undefined if absent. */
function readFile(bytes: Uint8Array, readImage: ReadImage, path: string): Uint8Array | undefined {
  return readImage(bytes).files.find((f) => f.path === path)?.bytes;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Decode base64 to bytes without a Node built-in (atob is isomorphic). */
function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) & 0xff;
  return out;
}

/** ASCII text to bytes. */
function textToBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff;
  return out;
}

/** Split a file's bytes into non-empty trimmed lines (CRLF or LF tolerated). */
function fileLines(bytes: Uint8Array): string[] {
  let text = "";
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i] ?? 0);
  return text
    .split(/\r\n|\n/)
    .map((l) => l.replace(/\r$/, ""))
    .filter((l) => l.trim() !== "");
}

/** A finished CheckResult from a pass flag and an evidence line. */
function result(check: Check, pass: boolean, evidence: string): CheckResult {
  return { id: check.id, description: check.description, rule: check.description, pass, evidence };
}

// --- record-exists (with the no-duplicate rule via expectCount) --------------

function evalRecordExists(check: Check, input: EvaluateCheckInput): CheckResult {
  const { record, expectCount } = readParams(check, "record-exists");
  const records = readInventory(input.examBytes, input.readImage);
  const matches = records
    .map((r, i) => ({ r, no: i + 1 }))
    .filter((m) => m.r.name === record.name);

  if (matches.length === 0) {
    return result(check, false, ev.missingRecord(record.name));
  }
  if (matches.length > expectCount) {
    return result(check, false, ev.duplicateRecord(record.name, matches.length));
  }
  // Exactly the expected count by name. Require the field values to match the
  // memo on the first occurrence (a positive-item check: name, qty and price).
  const expectedCents = Math.round(Number(record.price) * 100);
  const m = matches[0]!;
  const qtyOk = m.r.qty === record.qty;
  const priceOk = m.r.priceCents === expectedCents;
  if (matches.length === expectCount && qtyOk && priceOk) {
    return result(check, true, ev.foundExact(m.no, m.r.name, m.r.qty, m.r.priceCents));
  }
  if (matches.length !== expectCount) {
    // Fewer than expected (e.g. expectCount 2, found 1): treat as a count miss.
    return result(check, false, ev.duplicateRecord(record.name, matches.length));
  }
  // Right count, wrong field value.
  return result(check, false, ev.foundWrong(m.no, m.r.name, m.r.qty, m.r.priceCents, record.qty, record.price));
}

// --- record-absent -----------------------------------------------------------

function evalRecordAbsent(check: Check, input: EvaluateCheckInput): CheckResult {
  const { name } = readParams(check, "record-absent");
  const present = readInventory(input.examBytes, input.readImage).some((r) => r.name === name);
  return present
    ? result(check, false, ev.recordStillPresent(name))
    : result(check, true, ev.recordAbsent(name));
}

// --- number-close ------------------------------------------------------------

function evalNumberClose(check: Check, input: EvaluateCheckInput): CheckResult {
  const { name, field, expected, tolerance } = readParams(check, "number-close");
  const rec = readInventory(input.examBytes, input.readImage).find((r) => r.name === name);
  if (!rec) return result(check, false, ev.numberNoRecord(name));

  const actual = field === "price" ? rec.priceCents / 100 : rec.qty;
  const within = Math.abs(actual - expected) <= tolerance;
  const fmt = (n: number): string => (field === "price" ? centsToPrice(Math.round(n * 100)) : String(n));
  return within
    ? result(check, true, ev.numberClose(name, field, fmt(actual), fmt(expected)))
    : result(check, false, ev.numberFar(name, field, fmt(actual), fmt(expected), String(tolerance)));
}

// --- file-equals -------------------------------------------------------------

/** Normalize a file's bytes into lines for a lineMatch comparison. */
function normalizedLines(
  bytes: Uint8Array,
  opts: { trim: boolean; ignoreBlank: boolean; caseSensitive: boolean },
): string[] {
  let text = "";
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i] ?? 0);
  let lines = text.split(/\r\n|\n/).map((l) => l.replace(/\r$/, ""));
  if (opts.trim) lines = lines.map((l) => l.trim());
  if (opts.ignoreBlank) lines = lines.filter((l) => l !== "");
  if (!opts.caseSensitive) lines = lines.map((l) => l.toUpperCase());
  return lines;
}

/** Normalize expected lines the same way the file lines are normalized. */
function normalizeExpected(
  lines: string[],
  opts: { trim: boolean; caseSensitive: boolean },
): string[] {
  let out = lines;
  if (opts.trim) out = out.map((l) => l.trim());
  if (!opts.caseSensitive) out = out.map((l) => l.toUpperCase());
  return out;
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function evalFileEquals(check: Check, input: EvaluateCheckInput): CheckResult {
  const params = readParams(check, "file-equals");
  const actual = readFile(input.examBytes, input.readImage, params.path);

  // Form 0: presence only (a truthful "exists" rule, independent of content).
  if (params.existsOnly === true) {
    return actual !== undefined
      ? result(check, true, ev.filePresent(params.path))
      : result(check, false, ev.fileMissing(params.path));
  }

  if (actual === undefined) return result(check, false, ev.fileMissing(params.path));

  // Form 1a: compare to a file on the IMMUTABLE INITIAL disk (t4 source bytes).
  if (params.sameAsInitialPath !== undefined) {
    const source = readFile(input.initialBytes, input.readImage, params.sameAsInitialPath);
    if (source === undefined) {
      // The source file is not on the initial disk: a task-definition error.
      return result(check, false, ev.fileMissing(params.sameAsInitialPath));
    }
    return sameBytes(actual, source)
      ? result(check, true, ev.filesIdenticalInitial(params.path, params.sameAsInitialPath))
      : result(check, false, ev.filesDifferInitial(params.path, params.sameAsInitialPath));
  }

  // Form 1b: compare to another file on the same exam disk.
  if (params.sameAsPath !== undefined) {
    const other = readFile(input.examBytes, input.readImage, params.sameAsPath);
    if (other === undefined) {
      return result(check, false, ev.fileMissing(params.sameAsPath));
    }
    return sameBytes(actual, other)
      ? result(check, true, ev.filesIdentical(params.path, params.sameAsPath))
      : result(check, false, ev.filesDiffer(params.path, params.sameAsPath));
  }

  // Form 2: normalized ordered line comparison at a position (t6).
  if (params.lineMatch !== undefined) {
    const lm = params.lineMatch;
    const lines = normalizedLines(actual, {
      trim: lm.trim,
      ignoreBlank: lm.ignoreBlank,
      caseSensitive: lm.caseSensitive,
    });
    const expected = normalizeExpected(lm.lines, { trim: lm.trim, caseSensitive: lm.caseSensitive });

    if (lm.position === "body") {
      // The body check judges only the body, independent of the greeting and the
      // sign-off. It strips the known anchors ONLY where they are actually
      // present — the exact greeting at the very first line, the exact sign-off
      // at the very last lines — then compares every remaining line to the
      // expected body. This lets the body pass both on the finished letter (with
      // greeting and sign-off) and on the untouched starting letter (with
      // neither), because the greeting and sign-off are scored by their own
      // required checks. Any changed, inserted or deleted body line still leaves
      // the remainder different from the expected body, so the body fails. A
      // stray extra line that is not an anchor stays in the remainder and fails.
      const before = normalizeExpected(lm.before ?? [], { trim: lm.trim, caseSensitive: lm.caseSensitive });
      const after = normalizeExpected(lm.after ?? [], { trim: lm.trim, caseSensitive: lm.caseSensitive });

      let body = lines;
      // Strip the greeting anchor only if the leading lines match it exactly.
      if (before.length > 0 && arraysEqual(body.slice(0, before.length), before)) {
        body = body.slice(before.length);
      }
      // Strip the sign-off anchor only if the trailing lines match it exactly.
      if (after.length > 0 && body.length >= after.length && arraysEqual(body.slice(body.length - after.length), after)) {
        body = body.slice(0, body.length - after.length);
      }

      const ok = arraysEqual(body, expected);
      return ok
        ? result(check, true, ev.fileLinesAtPosition(params.path, lm.position))
        : result(check, false, ev.fileLinesAtPositionWrong(params.path, lm.position, expected, body));
    }

    const slice =
      lm.position === "first"
        ? lines.slice(0, expected.length)
        : lines.slice(Math.max(0, lines.length - expected.length)); // last
    const ok = arraysEqual(slice, expected);
    return ok
      ? result(check, true, ev.fileLinesAtPosition(params.path, lm.position))
      : result(check, false, ev.fileLinesAtPositionWrong(params.path, lm.position, expected, slice));
  }

  // Form 3: byte-exact compare to a literal (text or base64).
  const expectedBytes =
    params.base64 !== undefined
      ? base64ToBytes(params.base64)
      : params.text !== undefined
        ? textToBytes(params.text)
        : new Uint8Array(0);
  return sameBytes(actual, expectedBytes)
    ? result(check, true, ev.fileEqual(params.path))
    : result(check, false, ev.fileDiffers(params.path, expectedBytes.length, actual.length));
}

// --- file-lines-set ----------------------------------------------------------

function evalFileLinesSet(check: Check, input: EvaluateCheckInput): CheckResult {
  const { path, lines, trim, caseFold } = readParams(check, "file-lines-set");
  const actualBytes = readFile(input.examBytes, input.readImage, path);
  if (actualBytes === undefined) return result(check, false, ev.fileMissing(path));

  // Lines are always split on CRLF/LF with blank lines dropped; trim and
  // case-fold are applied to both actual and expected when requested, so the
  // documented t5 comparison ("trim spaces; ignore case and order") holds while
  // the match stays an exact set (no extra and no missing names).
  const norm = (l: string): string => {
    let s = l;
    if (trim) s = s.trim();
    if (caseFold) s = s.toUpperCase();
    return s;
  };
  const actual = new Set(fileLines(actualBytes).map(norm).filter((l) => l !== ""));
  const expected = new Set(lines.map(norm).filter((l) => l !== ""));
  const missing = [...expected].filter((l) => !actual.has(l));
  const extra = [...actual].filter((l) => !expected.has(l));
  return missing.length === 0 && extra.length === 0
    ? result(check, true, ev.fileLinesMatch(path))
    : result(check, false, ev.fileLinesDiffer(path, missing, extra));
}

// --- screen-at-prompt (the only frame-reading check, R5.5) -------------------

function evalScreenAtPrompt(check: Check, input: EvaluateCheckInput): CheckResult {
  const { prompt, cursorAfterPrompt } = readParams(check, "screen-at-prompt");
  if (input.finalFrame === null) return result(check, false, ev.noFrame());

  if (!cursorAfterPrompt) {
    const atPrompt = input.finalFrame.rows.some((row) => row.includes(prompt));
    return atPrompt
      ? result(check, true, ev.atPrompt(prompt))
      : result(check, false, ev.notAtPrompt(prompt));
  }

  // Strict: the cursor must sit immediately after the last prompt on its row.
  const cursor = input.finalFrame.cursor;
  const row = input.finalFrame.rows[cursor.row] ?? "";
  const idx = row.lastIndexOf(prompt);
  const expectedCol = idx === -1 ? -1 : idx + prompt.length;
  const ok = idx !== -1 && cursor.col === expectedCol;
  return ok
    ? result(check, true, ev.cursorAfterPrompt(prompt, cursor.row, cursor.col))
    : result(check, false, ev.cursorNotAfterPrompt(prompt, cursor.row, cursor.col));
}

// --- unchanged-except (collateral, delegated to collateral.ts) ---------------

function evalUnchangedExcept(check: Check, input: EvaluateCheckInput): CheckResult {
  const { items, files } = readParams(check, "unchanged-except");
  const r = evaluateUnchangedExcept({
    initialBytes: input.initialBytes,
    examBytes: input.examBytes,
    readImage: input.readImage,
    params: { scope: { items, files } },
    id: check.id,
    description: check.description,
  });
  return { id: r.id, description: r.description, rule: r.rule, pass: r.pass, evidence: r.evidence };
}

type Evaluator = (check: Check, input: EvaluateCheckInput) => CheckResult;

const EVALUATORS: { [K in CheckKind]: Evaluator } = {
  "record-exists": evalRecordExists,
  "record-absent": evalRecordAbsent,
  "number-close": evalNumberClose,
  "file-equals": evalFileEquals,
  "file-lines-set": evalFileLinesSet,
  "screen-at-prompt": evalScreenAtPrompt,
  "unchanged-except": evalUnchangedExcept,
};

/**
 * Evaluate one check against the disks and the final frame, returning its
 * display-ready result. Throws an actionable error for a kind with no evaluator
 * (R13.5).
 */
export function evaluateCheck(input: EvaluateCheckInput): CheckResult {
  const evaluator = EVALUATORS[input.check.kind as CheckKind];
  if (!evaluator) {
    throw new Error(
      `check ${JSON.stringify(input.check.id)}: no evaluator for check kind ${JSON.stringify(input.check.kind)}`,
    );
  }
  return evaluator(input.check, input);
}
