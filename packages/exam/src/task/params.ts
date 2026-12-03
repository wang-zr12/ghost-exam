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
}

/** Params for `file-lines-set`: a file whose lines must equal a set. */
export interface FileLinesSetParams {
  path: string;
  lines: string[];
}

/** Params for `screen-at-prompt`: the final frame must show a DOS prompt. */
export interface ScreenAtPromptParams {
  /** The drive prompt that must be visible, e.g. "B:\\>". */
  prompt: string;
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
      return out as CheckParamsByKind[K];
    }
    case "file-lines-set":
      return {
        path: asString(check, obj, "path"),
        lines: asStringArray(check, obj, "lines"),
      } as CheckParamsByKind[K];
    case "screen-at-prompt":
      return { prompt: asString(check, obj, "prompt") } as CheckParamsByKind[K];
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
