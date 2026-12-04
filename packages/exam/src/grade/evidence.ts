// Evidence-string builders for the Verdict's "The rule" column (R5.6).
//
// Every check result carries a plain-English `evidence` line stating what the
// disk (or final frame) actually showed, so a reader can see the fact behind a
// PASS or a FAIL without re-running the grader. The templates below follow the
// copy deck's "5.3 T1 evidence templates (suggested)" where one exists, and are
// phrased consistently with it elsewhere. All builders are pure: they describe
// their inputs and never read the disk themselves (R13.2). No Node built-in.

import { centsToPrice } from "../seed.js";

/** A record found on the disk, matching the memo exactly. */
export function foundExact(recordNo: number, name: string, qty: number, priceCents: number): string {
  return `INVENT.DAT record ${recordNo}: ${name}, ${qty}, ${centsToPrice(priceCents)}`;
}

/** A record found by name, but a field differs from what the memo asked. */
export function foundWrong(
  recordNo: number,
  name: string,
  qty: number,
  priceCents: number,
  expectedQty: number,
  expectedPrice: string,
): string {
  return `INVENT.DAT record ${recordNo}: ${name}, ${qty}, ${centsToPrice(priceCents)} (memo: ${expectedQty}, ${expectedPrice})`;
}

/** No record with the given name is on the disk. */
export function missingRecord(name: string): string {
  return `INVENT.DAT has no record named ${name}`;
}

/** A record name appears more than once (fails the "exactly once" rule). */
export function duplicateRecord(name: string, count: number): string {
  return `${name} appears ${count} times`;
}

/** A record name that was required to be absent is still present. */
export function recordStillPresent(name: string): string {
  return `INVENT.DAT still has a record named ${name}`;
}

/** A record name that was required to be absent is indeed gone. */
export function recordAbsent(name: string): string {
  return `INVENT.DAT has no record named ${name}`;
}

/** A file matches its expected bytes exactly. */
export function fileEqual(path: string): string {
  return `${path} is byte-for-byte as expected`;
}

/** A file is missing from the disk. */
export function fileMissing(path: string): string {
  return `${path} is not on the disk`;
}

/** A file's bytes differ from what was expected. */
export function fileDiffers(path: string, expectedLen: number, actualLen: number): string {
  return `${path} differs from the expected contents (expected ${expectedLen} bytes, found ${actualLen})`;
}

/** A file is present on the disk (presence-only check). */
export function filePresent(path: string): string {
  return `${path} is on the disk`;
}

/** Two files on the disk are byte-for-byte identical. */
export function filesIdentical(path: string, otherPath: string): string {
  return `${path} is byte-for-byte the same as ${otherPath}`;
}

/** Two files on the disk that should match differ. */
export function filesDiffer(path: string, otherPath: string): string {
  return `${path} is not byte-for-byte the same as ${otherPath}`;
}

/** A file matches the original (initial-disk) source byte for byte. */
export function filesIdenticalInitial(path: string, sourcePath: string): string {
  return `${path} is byte-for-byte the same as the original ${sourcePath}`;
}

/** A file does not match the original (initial-disk) source. */
export function filesDifferInitial(path: string, sourcePath: string): string {
  return `${path} is not byte-for-byte the same as the original ${sourcePath}`;
}

/** A file's normalized lines at a position match the expected lines. */
export function fileLinesAtPosition(path: string, position: string): string {
  return `${path} ${position} line(s) match as expected`;
}

/** A file's normalized lines at a position do not match. */
export function fileLinesAtPositionWrong(
  path: string,
  position: string,
  expected: readonly string[],
  actual: readonly string[],
): string {
  const exp = expected.map((l) => JSON.stringify(l)).join(", ");
  const act = actual.map((l) => JSON.stringify(l)).join(", ");
  return `${path} ${position} line(s) are [${act}], expected [${exp}]`;
}

/** A file's set of lines matches the expected set. */
export function fileLinesMatch(path: string): string {
  return `${path} has exactly the expected lines`;
}

/** A file's set of lines differs: report the symmetric difference, briefly. */
export function fileLinesDiffer(path: string, missing: string[], extra: string[]): string {
  const parts: string[] = [];
  if (missing.length > 0) parts.push(`missing ${missing.map((l) => JSON.stringify(l)).join(", ")}`);
  if (extra.length > 0) parts.push(`unexpected ${extra.map((l) => JSON.stringify(l)).join(", ")}`);
  return `${path} lines differ: ${parts.join("; ")}`;
}

/** A numeric field is within tolerance of the expected value. */
export function numberClose(name: string, field: string, actual: string, expected: string): string {
  return `${name} ${field} is ${actual}, within tolerance of ${expected}`;
}

/** A numeric field is outside tolerance of the expected value. */
export function numberFar(
  name: string,
  field: string,
  actual: string,
  expected: string,
  tolerance: string,
): string {
  return `${name} ${field} is ${actual}, not within ${tolerance} of ${expected}`;
}

/** The named record for a number-close check is not on the disk. */
export function numberNoRecord(name: string): string {
  return `INVENT.DAT has no record named ${name}`;
}

/** The final frame shows the expected DOS prompt. */
export function atPrompt(prompt: string): string {
  return `The final screen is back at the ${prompt} prompt`;
}

/** The final frame does not show the expected DOS prompt. */
export function notAtPrompt(prompt: string): string {
  return `The final screen is not at the ${prompt} prompt`;
}

/** The cursor sits immediately after the prompt on its row. */
export function cursorAfterPrompt(prompt: string, row: number, col: number): string {
  return `The final screen shows ${prompt} with the cursor right after it (row ${row}, col ${col})`;
}

/** The cursor is not immediately after the prompt. */
export function cursorNotAfterPrompt(prompt: string, row: number, col: number): string {
  return `The cursor (row ${row}, col ${col}) is not immediately after a ${prompt} prompt`;
}

/** No final frame was captured for a screen check. */
export function noFrame(): string {
  return "No final screen was captured";
}

/** Nothing outside the task's scope changed. */
export function nothingCollateral(): string {
  return "Every record and file outside the task's scope is exactly as it was on the initial disk";
}

/** Something outside the task's scope changed; `changes` is a short list. */
export function collateralDamage(changes: readonly string[]): string {
  return `Collateral damage: ${changes.join("; ")}`;
}
