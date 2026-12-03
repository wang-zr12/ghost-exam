// Node-only asset loader for the exam disk builder.
//
// Reads the runtime binaries from third_party/ and the ACME program from
// apps-1991/, returning them as raw bytes for the isomorphic disk builder.
// This is the only place that touches the filesystem.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import type { AcmeProgram, RuntimeBinaries } from "../disk-builder.js";

/** The repository root, resolved from this file's location (packages/exam/src/node). */
export function repoRoot(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, "..", "..", "..", "..");
}

function readBytes(path: string): Uint8Array {
  const buf = readFileSync(path);
  // Return a Uint8Array view over exactly the file's bytes.
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
}

/**
 * Read a DOS text file and normalize its line endings to CRLF. The working
 * tree may hold LF (depending on git's autocrlf and the checkout), but the
 * disk builder must place CRLF explicitly, so DOS tools and the grader see the
 * exact bytes. ASCII only.
 */
function readDosText(path: string): Uint8Array {
  const raw = readFileSync(path, "latin1");
  const crlf = raw.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
  const bytes = new Uint8Array(crlf.length);
  for (let i = 0; i < crlf.length; i++) bytes[i] = crlf.charCodeAt(i) & 0xff;
  return bytes;
}

/** Load bwBASIC and the DOS extender from third_party/bwbasic. */
export function loadRuntimeBinaries(root = repoRoot()): RuntimeBinaries {
  return {
    bwbasic: readBytes(resolve(root, "third_party", "bwbasic", "BWBASIC.EXE")),
    dos4gw: readBytes(resolve(root, "third_party", "bwbasic", "DOS4GW.EXE")),
  };
}

/** Load the ACME program files from apps-1991. DOS text is normalized to CRLF. */
export function loadAcmeProgram(root = repoRoot()): AcmeProgram {
  return {
    inventBas: readDosText(resolve(root, "apps-1991", "INVENT.BAS")),
    inventBat: readDosText(resolve(root, "apps-1991", "INVENT.BAT")),
  };
}
