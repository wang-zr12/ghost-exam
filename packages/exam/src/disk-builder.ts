// Deterministic B: (exam floppy) image builder.
//
// Given the ACME program, the seed data, the bwBASIC runtime binaries and a
// task's fixtures, this produces the 1.44 MB FAT12 image an examinee boots
// into. The same inputs always produce identical bytes:
//   - every file is given the same fixed DOS timestamp,
//   - files are placed in a fixed, sorted order,
//   - fat12's buildImage is deterministic by contract.
//
// fat12's buildImage is injected (the shared API) so this module stays
// isomorphic and independent of the fat12 package during the parallel build.
// Platform code that reads the binaries from disk lives in src/node/.

import type { BuildImage, FileEntry } from "./fat12-api.js";
import { serializeInvent, seedToRecords } from "./invent-dat.js";
import { SEED_INVENTORY } from "./seed.js";

/**
 * The fixed DOS timestamp stamped on every file on the exam floppy, so the
 * image is byte-identical run to run. It is the exam's frozen clock:
 * 31 October 1991, 23:47:00. Constructed in UTC so it does not vary with the
 * builder's local time zone.
 */
export const EXAM_EPOCH = new Date(Date.UTC(1991, 9, 31, 23, 47, 0));

/** The DOS volume label for the exam floppy. */
export const EXAM_VOLUME_LABEL = "ACME EXAM";

/** The runtime binaries the floppy must carry, as raw bytes. */
export interface RuntimeBinaries {
  /** bwBASIC interpreter (third_party/bwbasic/BWBASIC.EXE). */
  bwbasic: Uint8Array;
  /** DOS extender (third_party/bwbasic/DOS4GW.EXE). */
  dos4gw: Uint8Array;
}

/** The ACME program files, as raw bytes (CRLF already applied by the loader). */
export interface AcmeProgram {
  /** INVENT.BAS source. */
  inventBas: Uint8Array;
  /** INVENT.BAT launcher. */
  inventBat: Uint8Array;
}

/** Everything needed to build one task's floppy. */
export interface BuildExamDiskInput {
  /** The task id, e.g. "t1". Used only for error messages. */
  taskId: string;
  binaries: RuntimeBinaries;
  program: AcmeProgram;
  /**
   * The starting INVENT.DAT bytes. Defaults to the seed inventory when omitted.
   * A task that ships a mutated starting file can override it.
   */
  inventDat?: Uint8Array;
  /**
   * Extra per-task fixtures (e.g. LETTER.TXT for t6). Paths are uppercase,
   * slash-separated DOS 8.3. Must not collide with the base files.
   */
  fixtures?: FileEntry[];
}

/** The base file paths this builder always places, reserved against fixture collisions. */
const BASE_PATHS = ["BWBASIC.EXE", "DOS4GW.EXE", "INVENT.BAS", "INVENT.BAT", "INVENT.DAT"] as const;

/** The seed INVENT.DAT bytes, built from the canonical seed inventory. */
export function seedInventDat(): Uint8Array {
  return serializeInvent(seedToRecords(SEED_INVENTORY));
}

/**
 * Assemble the full, sorted file list for an exam floppy. Exposed so tests and
 * the index script can inspect placement without running fat12.
 */
export function examDiskFiles(input: BuildExamDiskInput): FileEntry[] {
  const inventDat = input.inventDat ?? seedInventDat();

  const base: FileEntry[] = [
    { path: "BWBASIC.EXE", bytes: input.binaries.bwbasic, date: EXAM_EPOCH },
    { path: "DOS4GW.EXE", bytes: input.binaries.dos4gw, date: EXAM_EPOCH },
    { path: "INVENT.BAS", bytes: input.program.inventBas, date: EXAM_EPOCH },
    { path: "INVENT.BAT", bytes: input.program.inventBat, date: EXAM_EPOCH },
    { path: "INVENT.DAT", bytes: inventDat, date: EXAM_EPOCH },
  ];

  const fixtures = (input.fixtures ?? []).map((f) => ({
    path: f.path,
    bytes: f.bytes,
    date: f.date ?? EXAM_EPOCH,
  }));

  const reserved = new Set<string>(BASE_PATHS);
  for (const f of fixtures) {
    if (reserved.has(f.path)) {
      throw new Error(
        `task ${input.taskId}: fixture ${JSON.stringify(f.path)} collides with a base file; choose a different path`,
      );
    }
    reserved.add(f.path);
  }

  // Deterministic ordering: base files in declared order, then fixtures sorted
  // by path. fat12 is expected to order entries deterministically too; sorting
  // here makes the input itself stable regardless of fixture insertion order.
  fixtures.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

  return [...base, ...fixtures];
}

/**
 * Build the 1.44 MB FAT12 exam floppy for a task. `buildImage` is injected
 * (the fat12 shared API). The result is deterministic for identical inputs.
 */
export function buildExamDisk(buildImage: BuildImage, input: BuildExamDiskInput): Uint8Array {
  const files = examDiskFiles(input);
  return buildImage({
    geometry: "1440K",
    label: EXAM_VOLUME_LABEL,
    files,
  });
}
