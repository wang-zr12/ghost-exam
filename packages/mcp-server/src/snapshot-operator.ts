// The deterministic common starting snapshot operator.
//
// A task's exam always starts from one identical frozen moment: a Node-made v86
// state, booted to the `B:\>` prompt with the exam clock already set, snapshot
// and persisted. Every exam session restores that same state, and the human
// browser restores the same bytes shipped as a static asset, so the trace
// header's `snapshotSha256` is stable run to run and process to process.
//
// Booting and snapshotting afresh on every `start_exam` produced a different
// state each time (timers, allocation order), so the header hash drifted. The
// operator fixes that by generating the snapshot once per cache key and reusing
// the exact persisted bytes thereafter — across processes.
//
// The cache is a private, local, gitignored directory. An entry is keyed by the
// SHA-256 of every build input that can change the state — the boot floppy, the
// task's fresh B: disk, the BIOS pair and the v86 wasm — plus the exam version
// and an operator format version. On every read the operator validates the
// entry's metadata and recomputes the state's SHA-256; a corrupted, incomplete
// or mismatched entry is never trusted.
//
// Cross-process publication. Fresh v86 boots are NOT byte-identical: different
// processes racing the same key generate different state bytes. So the cache
// must have a single, atomic publication point and the winner's bytes must be
// the ones every contender ends up with. An entry is published as a directory
// `<key>/` holding `state` and `meta.json`. A contender fully populates a unique
// staging directory, then atomically renames it onto the canonical directory.
// The rename is the publication point: it succeeds for exactly one contender
// (the canonical name does not yet exist) and fails for the losers (the name is
// now a non-empty directory, which rename refuses to clobber). Losers then read
// and validate the winner's published bytes rather than returning their own, so
// every process sees one hash. A valid canonical entry is never replaced.
//
// Node-only (it reads and writes the cache). Named exports only. The v86 boot is
// injected as `generate`, so this module does no emulation itself and stays
// unit-testable with no emulator. English throughout (R13.4).

import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  rmSync,
} from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { join } from "node:path";

/** Bump when the on-disk entry layout or the generation recipe changes. */
export const SNAPSHOT_FORMAT_VERSION = 1;

/** Every input that can change the generated v86 state, as raw bytes. */
export interface SnapshotBuildInputs {
  /** The task id, recorded in metadata for provenance only. */
  readonly taskId: string;
  /** The exam version, part of the key so a version bump invalidates the cache. */
  readonly examVersion: string;
  /** The curated boot floppy (A:) bytes. */
  readonly bootFloppy: Uint8Array;
  /** The task's deterministic fresh B: disk bytes. */
  readonly freshDisk: Uint8Array;
  /** SeaBIOS image bytes. */
  readonly bios: Uint8Array;
  /** VGA BIOS image bytes. */
  readonly vgaBios: Uint8Array;
  /** The v86 wasm bytes (its identity pins the emulator build). */
  readonly wasm: Uint8Array;
}

/** The per-input SHA-256 hashes recorded in an entry's metadata. */
export interface SnapshotInputHashes {
  readonly bootFloppy: string;
  readonly freshDisk: string;
  readonly bios: string;
  readonly vgaBios: string;
  readonly wasm: string;
  readonly examVersion: string;
}

/** The metadata persisted next to a snapshot's state bytes. */
export interface SnapshotMetadata {
  readonly formatVersion: number;
  readonly key: string;
  readonly stateSha256: string;
  readonly stateBytes: number;
  readonly taskId: string;
  readonly examVersion: string;
  readonly inputs: SnapshotInputHashes;
  readonly createdAt: string;
}

/** A validated snapshot entry: the state bytes plus their hash and metadata. */
export interface SnapshotEntry {
  readonly key: string;
  readonly state: ArrayBuffer;
  readonly stateSha256: string;
  readonly metadata: SnapshotMetadata;
}

/** How the operator produces a fresh state on a cache miss (boots v86). */
export type GenerateSnapshot = (inputs: SnapshotBuildInputs) => Promise<ArrayBuffer>;

/** Operator construction options. */
export interface SnapshotOperatorOptions {
  /** The private, local, gitignored cache directory. Created if absent. */
  readonly cacheDir: string;
  /** Generate a fresh state for the inputs. Injected so tests need no emulator. */
  readonly generate: GenerateSnapshot;
}

/** The operator surface: obtain a validated snapshot for the build inputs. */
export interface SnapshotOperator {
  /**
   * Return the common starting snapshot for the inputs. A valid published entry
   * is reused; otherwise the operator generates, publishes atomically and
   * returns the published bytes — which, under a race, are the winner's.
   */
  obtain(inputs: SnapshotBuildInputs): Promise<SnapshotEntry>;
}

function sha256Hex(bytes: Uint8Array | ArrayBuffer): string {
  const view = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  return createHash("sha256").update(view).digest("hex");
}

/** Per-input hashes, computed once and shared by the key and the metadata. */
function inputHashes(inputs: SnapshotBuildInputs): SnapshotInputHashes {
  return {
    bootFloppy: sha256Hex(inputs.bootFloppy),
    freshDisk: sha256Hex(inputs.freshDisk),
    bios: sha256Hex(inputs.bios),
    vgaBios: sha256Hex(inputs.vgaBios),
    wasm: sha256Hex(inputs.wasm),
    examVersion: sha256Hex(new TextEncoder().encode(inputs.examVersion)),
  };
}

/**
 * The cache key: a SHA-256 over the format version and every build-input hash.
 * The task id is deliberately excluded — the disk bytes already encode the task
 * — so two callers that build byte-identical machines share one snapshot.
 */
export function computeSnapshotKey(inputs: SnapshotBuildInputs): string {
  const h = inputHashes(inputs);
  const material = [
    `format=${SNAPSHOT_FORMAT_VERSION}`,
    `boot=${h.bootFloppy}`,
    `disk=${h.freshDisk}`,
    `bios=${h.bios}`,
    `vgaBios=${h.vgaBios}`,
    `wasm=${h.wasm}`,
    `examVersion=${h.examVersion}`,
  ].join("\n");
  return sha256Hex(new TextEncoder().encode(material));
}

/** The canonical entry directory for a key. */
function entryDir(cacheDir: string, key: string): string {
  return join(cacheDir, key);
}

/** The state and metadata file names inside an entry directory. */
const STATE_FILE = "state";
const META_FILE = "meta.json";

/** Create a snapshot operator over a cache directory and a generator. */
export function createSnapshotOperator(options: SnapshotOperatorOptions): SnapshotOperator {
  const { cacheDir, generate } = options;

  const obtain = async (inputs: SnapshotBuildInputs): Promise<SnapshotEntry> => {
    const key = computeSnapshotKey(inputs);
    const hashes = inputHashes(inputs);

    // Fast path: a valid published entry is reused as-is.
    const cached = readValidEntry(cacheDir, key, hashes);
    if (cached) return cached;

    // Miss or an invalid/incomplete published entry. Generate our own candidate,
    // then try to become the single publisher for this key.
    const state = await generate(inputs);
    const stateBytes = new Uint8Array(state);
    const stateSha256 = sha256Hex(stateBytes);
    const metadata: SnapshotMetadata = {
      formatVersion: SNAPSHOT_FORMAT_VERSION,
      key,
      stateSha256,
      stateBytes: stateBytes.byteLength,
      taskId: inputs.taskId,
      examVersion: inputs.examVersion,
      inputs: hashes,
      createdAt: new Date().toISOString(),
    };

    return publish(cacheDir, key, hashes, stateBytes, metadata, {
      key,
      state,
      stateSha256,
      metadata,
    });
  };

  return { obtain };
}

/**
 * Read and validate the published entry for `key`. Returns null (a miss) when
 * the entry directory is absent, incomplete (a file missing), unreadable, the
 * wrong format, keyed by different inputs, or when the stored state's hash no
 * longer matches its metadata — so a corrupted, incomplete or stale entry is
 * never trusted.
 */
function readValidEntry(
  cacheDir: string,
  key: string,
  expected: SnapshotInputHashes,
): SnapshotEntry | null {
  const dir = entryDir(cacheDir, key);
  const statePath = join(dir, STATE_FILE);
  const metaPath = join(dir, META_FILE);
  if (!existsSync(metaPath) || !existsSync(statePath)) return null;

  let metadata: SnapshotMetadata;
  try {
    metadata = JSON.parse(readFileSync(metaPath, "utf8")) as SnapshotMetadata;
  } catch {
    return null;
  }

  if (metadata.formatVersion !== SNAPSHOT_FORMAT_VERSION) return null;
  if (metadata.key !== key) return null;
  if (!inputsMatch(metadata.inputs, expected)) return null;

  let stateBytes: Uint8Array;
  try {
    const buf = readFileSync(statePath);
    stateBytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } catch {
    return null;
  }

  const actualHash = sha256Hex(stateBytes);
  if (actualHash !== metadata.stateSha256) return null;
  if (metadata.stateBytes !== stateBytes.byteLength) return null;

  // Copy into a standalone ArrayBuffer so callers never see a view over a
  // larger Node Buffer pool.
  const state = stateBytes.slice().buffer;
  return { key, state, stateSha256: actualHash, metadata };
}

function inputsMatch(a: SnapshotInputHashes, b: SnapshotInputHashes): boolean {
  return (
    a.bootFloppy === b.bootFloppy &&
    a.freshDisk === b.freshDisk &&
    a.bios === b.bios &&
    a.vgaBios === b.vgaBios &&
    a.wasm === b.wasm &&
    a.examVersion === b.examVersion
  );
}

/**
 * Publish our candidate as the entry for `key`, or defer to whoever already
 * did. Returns the validated published entry — ours if we win the rename, the
 * winner's if we lose.
 *
 * The single publication point is one atomic directory rename:
 *
 *   1. Fully populate a unique staging directory with `state` and `meta.json`.
 *   2. Rename the staging directory onto the canonical `<key>/` directory.
 *
 * Renaming a directory onto a name that is already a non-empty directory fails
 * (ENOTEMPTY/EEXIST/EPERM across platforms). So exactly one contender's rename
 * takes effect and the rest fail; a published entry is never clobbered by a
 * racer. On a loss we read and validate the winner. A canonical directory that
 * is present but invalid (incomplete, corrupt, or keyed differently) is handled
 * explicitly: only a single generating caller — not a racing loser — may clear
 * and replace it, and a *valid* entry is never cleared.
 */
function publish(
  cacheDir: string,
  key: string,
  expected: SnapshotInputHashes,
  stateBytes: Uint8Array,
  metadata: SnapshotMetadata,
  own: SnapshotEntry,
): SnapshotEntry {
  mkdirSync(cacheDir, { recursive: true });
  const canonical = entryDir(cacheDir, key);

  // Populate a unique staging directory fully before publishing anything.
  const staging = join(
    cacheDir,
    `.staging-${key}-${process.pid}-${randomBytes(6).toString("hex")}`,
  );
  mkdirSync(staging, { recursive: true });
  try {
    writeFileSync(join(staging, STATE_FILE), stateBytes, { flush: true });
    writeFileSync(
      join(staging, META_FILE),
      new TextEncoder().encode(JSON.stringify(metadata, null, 2)),
      { flush: true },
    );

    for (;;) {
      // Try to become the publisher. On a fresh key this succeeds atomically.
      if (tryRenameIntoPlace(staging, canonical)) {
        // We won: re-read through the validator so we return exactly the
        // published bytes (and detect any immediate corruption).
        const published = readValidEntry(cacheDir, key, expected);
        return published ?? own;
      }

      // We lost the rename: a directory already sits at the canonical name.
      const published = readValidEntry(cacheDir, key, expected);
      if (published) return published;

      // The canonical directory exists but is not a valid entry: incomplete,
      // corrupt, or keyed differently. Never trust it. A valid entry can never
      // reach this branch, so clearing it cannot destroy good data. Clear it and
      // retry our publication; if a concurrent writer republishes first, the
      // next readValidEntry picks their valid entry up.
      try {
        rmSync(canonical, { recursive: true, force: true });
      } catch {
        // Another process may be clearing or republishing concurrently. Loop:
        // the next attempt re-reads a (possibly now valid) entry or retries.
      }
    }
  } finally {
    // Remove the staging directory if our rename did not consume it.
    if (existsSync(staging)) {
      try {
        rmSync(staging, { recursive: true, force: true });
      } catch {
        /* best effort */
      }
    }
  }
}

/**
 * Attempt to atomically move `staging` onto `canonical`. Returns true if we
 * published, false if the canonical name is already occupied by a directory
 * (another contender published first). Rethrows unexpected errors.
 */
function tryRenameIntoPlace(staging: string, canonical: string): boolean {
  // Skip the rename when the canonical name is already taken, so we do not even
  // attempt to clobber a published entry. This is an optimization and a guard;
  // the rename itself is still the authority under a true race.
  if (existsSync(canonical)) return false;
  try {
    renameSync(staging, canonical);
    return true;
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    // The canonical name was taken between our check and the rename: a loss.
    if (code === "ENOTEMPTY" || code === "EEXIST" || code === "EPERM" || code === "EACCES") {
      return false;
    }
    throw err;
  }
}
