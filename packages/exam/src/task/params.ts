// Typed accessors over a check's `params` bag.
//
// `TaskSpec.checks[].params` is an open `Record<string, unknown>` in the shared
// contract so the schema stays stable across check kinds. The grader needs the
// concrete param shape per `CheckKind`; these accessors validate and narrow a
// check's params to that shape, throwing an actionable error when a required
// param is missing or the wrong type (R3.2, R13.5). Pure, no Node built-in
// (R13.1, R13.3).

import type { CheckKind, TaskSpec } from "@ghost-exam/contracts";

type Check = TaskSpec["checks"][number];

/** A single expected inventory record as named by a memo. */
export interface RecordParams {
  /** Upper-case item name, exactly as it must appear on the disk. */
  name: string;
  /** Expected quantity. */
  qty: number;
  /** Expected unit price as a two-decimal string, e.g. "12.95". */
  price: string;
}

/** Params for `record-exists`: the record that must be on the disk. */
export interface RecordExistsParams {
  record: RecordParams;
  /**
   * How many matching records are required. Defaults to 1, which realizes the
   * copy-deck "no duplicates" rule: the evaluator fails on 0 or >= 2 matches.
   */
  expectCount: number;
}

/** Params for `record-absent`: a record name that must not be on the disk. */
export interface RecordAbsentParams {
  name: string;
}

/** Params for `number-close`: a numeric field compared within a tolerance. */
export interface NumberCloseParams {
  /** The record the field belongs to. */
  name: string;
  /** Which numeric field is compared. */
  field: "qty" | "price";
  /** The expected value (dollars for price, units for qty). */
  expected: number;
  /** Absolute tolerance allowed around `expected`. */
  tolerance: number;
}

/** Params for `file-equals`: a file whose bytes must match exactly. */
export interface FileEqualsParams {
  path: string;
  /** Expected contents as text (CRLF applied by the builder) or base64. */
  text?: string;
  base64?: string;
  /**
   * Compare the file's bytes to ANOTHER file on the same exam disk, byte for
   * byte, instead of to a literal. When set, `text`/`base64` are ignored.
   */
  sameAsPath?: string;
  /**
   * Compare the file's bytes to a file on the IMMUTABLE INITIAL disk, byte for
   * byte. Used by t4: the backup must equal the ORIGINAL INVENT.DAT, so a run
   * that both changes INVENT.DAT and backs up the changed bytes does not pass.
   * When set, `text`/`base64`/`sameAsPath` are ignored.
   */
  sameAsInitialPath?: string;
  /**
   * Presence only: the check passes when the file is on the exam disk, whatever
   * its bytes. Used for a truthful "exists" public rule that is independent of
   * the content rule. When true, every other comparison param is ignored.
   */
  existsOnly?: boolean;
  /**
   * Compare the file as a normalized sequence of lines at a position, instead
   * of byte for byte. Used by t6 to check the greeting (first line), the
   * sign-off (last lines) and the body (the lines between), after normalizing
   * line endings, trimming each line and skipping blank lines. Backward
   * compatible: omitted for the byte-exact, `sameAsPath` and `sameAsInitialPath`
   * forms.
   */
  lineMatch?: LineMatchParams;
}

/** Where in the file a {@link LineMatchParams} applies. */
export type LineMatchPosition = "first" | "last" | "body";

/** A normalized ordered line comparison for `file-equals`. */
export interface LineMatchParams {
  /** Which part of the file the expected lines must match. */
  position: LineMatchPosition;
  /** The expected lines, in order, already normalized the same way. */
  lines: string[];
  /** Trim leading/trailing whitespace on each line before comparing. */
  trim: boolean;
  /** Skip blank lines (after trimming) before comparing. */
  ignoreBlank: boolean;
  /** Compare case-sensitively (true) or case-folded (false). */
  caseSensitive: boolean;
  /**
   * For `position: body` only: the lines that must immediately precede the body
   * (the greeting). The body check anchors the body between these lines and
   * {@link after}, so an inserted, deleted or altered line anywhere in the file
   * shifts the structure and fails the check. Defaults to one anchor line when
   * omitted, preserving the old "first line is the boundary" behaviour.
   */
  before?: string[];
  /**
   * For `position: body` only: the lines that must immediately follow the body
   * (the sign-off). Defaults to two anchor lines' worth when omitted.
   */
  after?: string[];
}

/** Params for `file-lines-set`: a file whose lines must equal a set. */
export interface FileLinesSetParams {
  path: string;
  lines: string[];
  /** Trim leading/trailing whitespace on each line before comparing. Default false. */
  trim: boolean;
  /** Case-fold each line before comparing (ignore case). Default false. */
  caseFold: boolean;
}

/** Params for `screen-at-prompt`: the final frame must show a DOS prompt. */
export interface ScreenAtPromptParams {
  /** The drive prompt that must be visible, e.g. "B:\\>". */
  prompt: string;
  /**
   * When true, the check is stricter: the prompt must be the last prompt on
   * its row and the cursor must sit immediately after it (same row, column one
   * past the prompt's last character). Used by t6, which requires the machine
   * to be left at the B:\\> prompt with the cursor after it, not merely the
   * text "B:\\>" somewhere in the frame. Default false (text-anywhere match).
   */
  cursorAfterPrompt: boolean;
}

/** Params for `unchanged-except`: the task's declared scope. */
export interface UnchangedExceptParams {
  /** Item names the task is allowed to add, change or remove. */
  items: string[];
  /** File paths the task is allowed to create, change or delete. */
  files: string[];
}

/** Map every CheckKind to its concrete param shape. */
export interface CheckParamsByKind {
  "record-exists": RecordExistsParams;
  "record-absent": RecordAbsentParams;
  "number-close": NumberCloseParams;
  "file-equals": FileEqualsParams;
  "file-lines-set": FileLinesSetParams;
  "screen-at-prompt": ScreenAtPromptParams;
  "unchanged-except": UnchangedExceptParams;
}

/** Throw an actionable error about a bad param on a check. */
function paramError(check: Check, detail: string): never {
  throw new Error(`check ${JSON.stringify(check.id)} (${check.kind}): ${detail}`);
}

function requireObject(check: Check): Record<string, unknown> {
  const p = check.params;
  if (p === undefined || p === null || typeof p !== "object" || Array.isArray(p)) {
    paramError(check, "params must be an object");
  }
  return p as Record<string, unknown>;
}

function asString(check: Check, obj: Record<string, unknown>, key: string): string {
  const v = obj[key];
  if (typeof v !== "string") paramError(check, `params.${key} must be a string`);
  return v;
}

function asNumber(check: Check, obj: Record<string, unknown>, key: string): number {
  const v = obj[key];
  if (typeof v !== "number" || !Number.isFinite(v)) {
    paramError(check, `params.${key} must be a finite number`);
  }
  return v;
}

function asStringArray(check: Check, obj: Record<string, unknown>, key: string): string[] {
  const v = obj[key];
  if (!Array.isArray(v) || v.some((e) => typeof e !== "string")) {
    paramError(check, `params.${key} must be an array of strings`);
  }
  return v as string[];
}

function asBoolean(check: Check, obj: Record<string, unknown>, key: string): boolean {
  const v = obj[key];
  if (typeof v !== "boolean") paramError(check, `params.${key} must be a boolean`);
  return v;
}

/** Validate and narrow a `file-equals` lineMatch param. */
function asLineMatch(check: Check, value: unknown): LineMatchParams {
  if (value === undefined || value === null || typeof value !== "object" || Array.isArray(value)) {
    paramError(check, "params.lineMatch must be an object");
  }
  const o = value as Record<string, unknown>;
  const position = o.position;
  if (position !== "first" && position !== "last" && position !== "body") {
    paramError(check, "params.lineMatch.position must be 'first', 'last' or 'body'");
  }
  const lines = o.lines;
  if (!Array.isArray(lines) || lines.some((e) => typeof e !== "string")) {
    paramError(check, "params.lineMatch.lines must be an array of strings");
  }
  const out: LineMatchParams = {
    position,
    lines: lines as string[],
    trim: typeof o.trim === "boolean" ? o.trim : true,
    ignoreBlank: typeof o.ignoreBlank === "boolean" ? o.ignoreBlank : true,
    caseSensitive: typeof o.caseSensitive === "boolean" ? o.caseSensitive : true,
  };
  if ("before" in o) {
    if (!Array.isArray(o.before) || o.before.some((e) => typeof e !== "string")) {
      paramError(check, "params.lineMatch.before must be an array of strings");
    }
    out.before = o.before as string[];
  }
  if ("after" in o) {
    if (!Array.isArray(o.after) || o.after.some((e) => typeof e !== "string")) {
      paramError(check, "params.lineMatch.after must be an array of strings");
    }
    out.after = o.after as string[];
  }
  return out;
}

function asRecord(check: Check, value: unknown, label: string): RecordParams {
  if (value === undefined || value === null || typeof value !== "object" || Array.isArray(value)) {
    paramError(check, `${label} must be an object with name, qty and price`);
  }
  const o = value as Record<string, unknown>;
  if (typeof o.name !== "string") paramError(check, `${label}.name must be a string`);
  if (typeof o.qty !== "number" || !Number.isFinite(o.qty)) {
    paramError(check, `${label}.qty must be a finite number`);
  }
  if (typeof o.price !== "string") paramError(check, `${label}.price must be a string`);
  return { name: o.name, qty: o.qty, price: o.price };
}

/**
 * Read a check's params narrowed to the shape of its kind. Throws if the check
 * is not of the requested kind or a param is missing or wrongly typed.
 */
export function readParams<K extends CheckKind>(
  check: Check,
  kind: K,
): CheckParamsByKind[K] {
  if (check.kind !== kind) {
    paramError(check, `expected a ${kind} check but got ${check.kind}`);
  }
  const obj = requireObject(check);
  switch (kind) {
    case "record-exists": {
      const expectCount = "expectCount" in obj ? asNumber(check, obj, "expectCount") : 1;
      return {
        record: asRecord(check, obj.record, "params.record"),
        expectCount,
      } as CheckParamsByKind[K];
    }
    case "record-absent":
      return { name: asString(check, obj, "name") } as CheckParamsByKind[K];
    case "number-close": {
      const field = asString(check, obj, "field");
      if (field !== "qty" && field !== "price") {
        paramError(check, "params.field must be 'qty' or 'price'");
      }
      return {
        name: asString(check, obj, "name"),
        field,
        expected: asNumber(check, obj, "expected"),
        tolerance: asNumber(check, obj, "tolerance"),
      } as CheckParamsByKind[K];
    }
    case "file-equals": {
      const out: FileEqualsParams = { path: asString(check, obj, "path") };
      if ("text" in obj) out.text = asString(check, obj, "text");
      if ("base64" in obj) out.base64 = asString(check, obj, "base64");
      if ("sameAsPath" in obj) out.sameAsPath = asString(check, obj, "sameAsPath");
      if ("sameAsInitialPath" in obj) out.sameAsInitialPath = asString(check, obj, "sameAsInitialPath");
      if ("existsOnly" in obj) out.existsOnly = asBoolean(check, obj, "existsOnly");
      if ("lineMatch" in obj) out.lineMatch = asLineMatch(check, obj.lineMatch);
      return out as CheckParamsByKind[K];
    }
    case "file-lines-set":
      return {
        path: asString(check, obj, "path"),
        lines: asStringArray(check, obj, "lines"),
        trim: "trim" in obj ? asBoolean(check, obj, "trim") : false,
        caseFold: "caseFold" in obj ? asBoolean(check, obj, "caseFold") : false,
      } as CheckParamsByKind[K];
    case "screen-at-prompt":
      return {
        prompt: asString(check, obj, "prompt"),
        cursorAfterPrompt:
          "cursorAfterPrompt" in obj ? asBoolean(check, obj, "cursorAfterPrompt") : false,
      } as CheckParamsByKind[K];
    case "unchanged-except":
      return {
        items: asStringArray(check, obj, "items"),
        files: asStringArray(check, obj, "files"),
      } as CheckParamsByKind[K];
    default: {
      // Exhaustiveness: every CheckKind is handled above.
      const never: never = kind;
      return never;
    }
  }
}
