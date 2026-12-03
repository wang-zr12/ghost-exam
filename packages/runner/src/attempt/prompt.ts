// The fixed examinee prompt (R3). One versioned file, identical for every
// harness and task. The version is the filename stem, so changing the text
// requires renaming the file to bump the recorded version (R3.6).

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RunnerError } from "../util/errors.js";

export interface ExamineePrompt {
  readonly version: string;
  readonly text: string;
}

// The current prompt file. Renaming this to examinee-v2.md bumps the recorded
// version (R3.6); a silent edit without a rename keeps the same version, which
// review catches.
const PROMPT_FILENAME = "examinee-v1.md";

// Resolve prompts/ relative to this module, so the loader works from source
// (tests) and from dist (built CLI). From src/attempt/prompt.ts the prompts
// directory is ../../prompts; from dist/attempt/prompt.js it is likewise.
function promptsDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..", "prompts");
}

export function loadExaminePrompt(
  filename: string = PROMPT_FILENAME,
): ExamineePrompt {
  const full = path.join(promptsDir(), filename);
  let text: string;
  try {
    text = readFileSync(full, "utf8");
  } catch {
    throw new RunnerError(
      `examinee prompt not found at ${full}; expected packages/runner/prompts/${filename}`,
    );
  }
  const version = path.basename(filename, path.extname(filename));
  return { version, text };
}
