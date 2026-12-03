// Node-side B: disk building for one task.
//
// The server keeps no FAT12 logic of its own: it resolves a task's disk fixture
// to builder inputs and calls `@ghost-exam/exam`'s deterministic
// `buildExamDisk`, injecting `@ghost-exam/fat12`'s `buildImage` (R3.1). The
// bytes are byte-identical run to run, so they are a stable grading baseline.
//
// This module reads the runtime binaries (third_party/) and the ACME program
// (apps-1991/) from the repo itself rather than through the exam package's node
// loaders, because the exam package exports only its isomorphic barrel. Reading
// here keeps the deep platform files off the public import surface while
// producing the exact same bytes the exam loaders would (CRLF-normalized text).
// This is Node-only and lives on the real-world side of the injection seam.
// English throughout (R13.4).

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { buildImage } from "@ghost-exam/fat12";
import {
  buildExamDisk,
  seedInventDat,
  type AcmeProgram,
  type BuildExamDiskInput,
  type RuntimeBinaries,
} from "@ghost-exam/exam";
import type { TaskSpec } from "@ghost-exam/contracts";

/** The generator ids the disk builder understands for the first-pass tasks. */
const KNOWN_GENERATORS = new Set(["acme-program", "seed-inventory"]);

/** Walk up from this module to the repository root (the dir holding third_party/). */
export function repoRoot(): string {
  // packages/mcp-server/src/disk.ts -> mcp-server -> packages -> repo root.
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, "..", "..", "..");
}

/** Read a file as exact bytes. */
function readBytes(path: string): Uint8Array {
  const buf = readFileSync(path);
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/** Read a DOS text file and normalize its line endings to CRLF (ASCII only). */
function readDosText(path: string): Uint8Array {
  const raw = readFileSync(path, "latin1");
  const crlf = raw.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
  const bytes = new Uint8Array(crlf.length);
  for (let i = 0; i < crlf.length; i++) bytes[i] = crlf.charCodeAt(i) & 0xff;
  return bytes;
}

/** Load bwBASIC and the DOS extender from third_party/bwbasic. */
function loadRuntimeBinaries(root: string): RuntimeBinaries {
  return {
    bwbasic: readBytes(resolve(root, "third_party", "bwbasic", "BWBASIC.EXE")),
    dos4gw: readBytes(resolve(root, "third_party", "bwbasic", "DOS4GW.EXE")),
  };
}

/** Load the ACME program files from apps-1991 (DOS text normalized to CRLF). */
function loadAcmeProgram(root: string): AcmeProgram {
  return {
    inventBas: readDosText(resolve(root, "apps-1991", "INVENT.BAS")),
    inventBat: readDosText(resolve(root, "apps-1991", "INVENT.BAT")),
  };
}

/**
 * Build the deterministic B: image for a task. For a `generators` fixture the
 * ids select the base layout (`acme-program` places bwBASIC, the extender and
 * the ACME program; `seed-inventory` places the seed INVENT.DAT). For a `files`
 * fixture the explicit files are placed as extra fixtures on the base layout.
 */
export function buildTaskDisk(task: TaskSpec, root: string = repoRoot()): Uint8Array {
  const binaries = loadRuntimeBinaries(root);
  const program = loadAcmeProgram(root);

  const input: BuildExamDiskInput = { taskId: task.id, binaries, program };

  if (task.disk.kind === "generators") {
    for (const id of task.disk.ids) {
      if (!KNOWN_GENERATORS.has(id)) {
        throw new Error(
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

/** Resolve a `files` fixture entry to its bytes (text or base64). */
function fixtureBytes(file: { path: string; text?: string; base64?: string }): Uint8Array {
  if (file.base64 !== undefined) {
    return new Uint8Array(Buffer.from(file.base64, "base64"));
  }
  if (file.text !== undefined) {
    const crlf = file.text.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
    const bytes = new Uint8Array(crlf.length);
    for (let i = 0; i < crlf.length; i++) bytes[i] = crlf.charCodeAt(i) & 0xff;
    return bytes;
  }
  throw new Error(`fixture ${JSON.stringify(file.path)} has neither text nor base64 content`);
}
