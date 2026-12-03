// Task loader: parse a YAML task file and validate it against the shared
// `TaskSpec` contract. Named exports only; no Node built-in, so this module
// stays isomorphic (R3.2, R13.1, R13.3).
//
// The TaskSpec schema is owned by @ghost-exam/contracts and consumed here
// unchanged. This module adds only parsing and actionable error reporting.

import { parse as parseYaml, YAMLParseError } from "yaml";
import { TaskSpec } from "@ghost-exam/contracts";
import type { ZodError } from "zod";

/**
 * Parse YAML task-file text and validate it against `TaskSpec`.
 *
 * On a YAML syntax error or a schema violation, throws an Error whose message
 * names the file and the failing field, built from the Zod issues
 * (e.g. `exam/v1/t1-receiving.yaml: checks[2].kind: Invalid option`) (R3.2,
 * R13.5). `fileName` is used only for those messages.
 */
export function loadTask(fileText: string, fileName: string): TaskSpec {
  let raw: unknown;
  try {
    raw = parseYaml(fileText);
  } catch (err) {
    if (err instanceof YAMLParseError) {
      throw new Error(`${fileName}: invalid YAML: ${err.message}`);
    }
    throw err;
  }

  const result = TaskSpec.safeParse(raw);
  if (!result.success) {
    throw new Error(`${fileName}: ${formatZodError(result.error)}`);
  }
  return result.data;
}

/** Render a ZodError as a compact, actionable, path-first message. */
function formatZodError(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? formatPath(issue.path) : "(root)";
      return `${path}: ${issue.message}`;
    })
    .join("; ");
}

/** Render a Zod issue path as `a.b[0].c`, the way it appears in the task file. */
function formatPath(path: ReadonlyArray<PropertyKey>): string {
  let out = "";
  for (const key of path) {
    if (typeof key === "number") {
      out += `[${key}]`;
    } else {
      out += out === "" ? String(key) : `.${String(key)}`;
    }
  }
  return out;
}
