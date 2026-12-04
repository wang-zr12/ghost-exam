// Reproduce a task's exam B: disk bytes from the current build inputs.
//
// Freeze and verify-lock both need the *actual* bytes an examinee boots into,
// so they can SHA-256 them (R8.1, R8.3, R16.1). The bytes come only from the
// current task YAML plus the deterministic build inputs in the repo — the task
// file, the seed inventory, the ACME program (apps-1991/), and the runtime
// binaries (third_party/). No recorded attempt, no committed image and nothing
// under runs/ is ever read: the lock pins what the task *is*, not what some run
// produced.
//
// The bytes are produced through the same isomorphic builder the MCP server
// serves from: `@ghost-exam/exam`'s deterministic `buildExamDisk`, injected with
// `@ghost-exam/fat12`'s real `buildImage`. Identical inputs give byte-identical
// output, so the hash the runner freezes matches the disk the server serves.
//
// This module is Node-only (it reads repo files), which is why it lives under
// src/freeze/ in the Node-only runner package. It reads the task file and the
// build inputs; it never writes anything.

import { readFileSync } from "node:fs";
import path from "node:path";
import { buildImage } from "@ghost-exam/fat12";
import {
  buildExamDisk,
  loadTask,
  seedInventDat,
  type AcmeProgram,
  type BuildExamDiskInput,
  type RuntimeBinaries,
} from "@ghost-exam/exam";
import type { TaskSpec } from "@ghost-exam/contracts";
import { RunnerError } from "../util/errors.js";

/** The generator ids the disk builder understands for the first-pass tasks. */
const KNOWN_GENERATORS = new Set(["acme-program", "seed-inventory"]);

/** Inputs needed to locate a task file and its deterministic build assets. */
export interface ExamDiskPaths {
  /** The frozen exam task directory, e.g. <repo>/exam/v1. */
  readonly examDir: string;
  /** The repository root holding third_party/ and apps-1991/. */
  readonly repoRoot: string;
}

/** Map a task id to its YAML file path inside the exam directory. */
export function taskFilePath(examDir: string, taskId: string): string {
  const slug = TASK_SLUGS[taskId];
  if (slug === undefined) {
    throw new RunnerError(
      `unknown task id "${taskId}"; expected one of ${Object.keys(TASK_SLUGS).join(", ")}`,
    );
  }
  return path.join(examDir, `${taskId}-${slug}.yaml`);
}

/**
 * The task-file slugs. Task ids are stable (t1 … t8) and a file name is the id
 * plus a slug. t1 is the hero task and the only one frozen first; the rest are
 * listed as they are authored. An id without a slug here is rejected rather
 * than guessed, so the freeze never hashes the wrong file.
 */
const TASK_SLUGS: Readonly<Record<string, string>> = {
  t1: "receiving",
  t2: "price",
  t3: "discontinued",
  t4: "backup",
  t5: "reorder",
  t6: "letter",
};

/** Read a task file's raw bytes (what gets hashed as the task-file SHA-256). */
export function readTaskBytes(paths: ExamDiskPaths, taskId: string): Uint8Array {
  const file = taskFilePath(paths.examDir, taskId);
  const buf = readFileSync(file);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/** Load and validate the current task spec from its YAML file. */
export function loadTaskSpec(paths: ExamDiskPaths, taskId: string): TaskSpec {
  const file = taskFilePath(paths.examDir, taskId);
  const text = readFileSync(file, "utf8");
  return loadTask(text, path.relative(paths.repoRoot, file));
}

/**
 * Build the deterministic B: image for a task from the current inputs. Mirrors
 * the MCP server's disk resolution exactly (generators select the base layout;
 * explicit `files` are placed as extra fixtures on it), so the bytes — and
 * therefore the hash — match the disk the server serves.
 */
export function buildTaskDiskBytes(
  paths: ExamDiskPaths,
  taskId: string,
): Uint8Array {
  const task = loadTaskSpec(paths, taskId);
  const binaries = loadRuntimeBinaries(paths.repoRoot);
  const program = loadAcmeProgram(paths.repoRoot);

  const input: BuildExamDiskInput = { taskId: task.id, binaries, program };

  if (task.disk.kind === "generators") {
    for (const id of task.disk.ids) {
      if (!KNOWN_GENERATORS.has(id)) {
        throw new RunnerError(
          `task ${task.id}: unknown disk generator ${JSON.stringify(id)}. ` +
            `Known generators: ${[...KNOWN_GENERATORS].join(", ")}.`,
        );
      }
    }
    input.inventDat = seedInventDat();
  } else {
    input.fixtures = task.disk.files.map((f) => ({
      path: f.path,
      bytes: fixtureBytes(f),
    }));
  }

  return buildExamDisk(buildImage, input);
}

// --- Node-only asset reading (deterministic build inputs) ------------------

function readBytes(file: string): Uint8Array {
  const buf = readFileSync(file);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/** Read a DOS text file and normalize line endings to CRLF (ASCII only). */
function readDosText(file: string): Uint8Array {
  const raw = readFileSync(file, "latin1");
  const crlf = raw.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
  const bytes = new Uint8Array(crlf.length);
  for (let i = 0; i < crlf.length; i++) bytes[i] = crlf.charCodeAt(i) & 0xff;
  return bytes;
}

function loadRuntimeBinaries(root: string): RuntimeBinaries {
  return {
    bwbasic: readBytes(path.resolve(root, "third_party", "bwbasic", "BWBASIC.EXE")),
    dos4gw: readBytes(path.resolve(root, "third_party", "bwbasic", "DOS4GW.EXE")),
  };
}

function loadAcmeProgram(root: string): AcmeProgram {
  return {
    inventBas: readDosText(path.resolve(root, "apps-1991", "INVENT.BAS")),
    inventBat: readDosText(path.resolve(root, "apps-1991", "INVENT.BAT")),
  };
}

function fixtureBytes(file: {
  path: string;
  text?: string;
  base64?: string;
}): Uint8Array {
  if (file.base64 !== undefined) {
    return new Uint8Array(Buffer.from(file.base64, "base64"));
  }
  if (file.text !== undefined) {
    const crlf = file.text.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
    const bytes = new Uint8Array(crlf.length);
    for (let i = 0; i < crlf.length; i++) bytes[i] = crlf.charCodeAt(i) & 0xff;
    return bytes;
  }
  throw new RunnerError(
    `fixture ${JSON.stringify(file.path)} has neither text nor base64 content`,
  );
}
