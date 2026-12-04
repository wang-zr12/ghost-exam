// The deterministic common starting snapshot operator.
//
// Every exam session (and the human browser) must start from one identical
// frozen moment for a task: the same Node-made v86 state restored, so the trace
// header's `snapshotSha256` is stable run to run and process to process. Booting
// and snapshotting afresh each time produced a different state each time, so the
// header hash drifted. The operator generates the snapshot once per cache key,
// persists it atomically to a private local cache, validates its metadata and
// state hash on every read, and hands back the exact persisted bytes.
//
// The real generation boots v86; here it is injected, so these tests exercise
// the keying, persistence, validation, concurrency and determinism with no
// emulator. The emulator-backed proof (identical restored screens) is @slow.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  mkdtempSync,
  rmSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
  statSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import {
  createSnapshotOperator,
  computeSnapshotKey,
  SNAPSHOT_FORMAT_VERSION,
  type SnapshotBuildInputs,
} from "../src/snapshot-operator.js";

let cacheDir: string;

beforeEach(() => {
  cacheDir = mkdtempSync(join(tmpdir(), "ge-snap-"));
});
afterEach(() => {
  rmSync(cacheDir, { recursive: true, force: true });
});

function inputs(overrides: Partial<SnapshotBuildInputs> = {}): SnapshotBuildInputs {
  return {
    taskId: "t1",
    examVersion: "v1",
    bootFloppy: new Uint8Array([1, 1, 1]),
    freshDisk: new Uint8Array([2, 2, 2]),
    bios: new Uint8Array([3, 3]),
    vgaBios: new Uint8Array([4, 4]),
    wasm: new Uint8Array([5, 5, 5, 5]),
    ...overrides,
  };
}

/** A deterministic fake v86 state for given inputs (not what v86 produces). */
function fakeState(ins: SnapshotBuildInputs): ArrayBuffer {
  const seed = ins.freshDisk.reduce((a, b) => a + b, ins.bootFloppy.length);
  return new Uint8Array([seed & 0xff, 0xaa, 0xbb, 0xcc]).buffer;
}

function sha256Hex(bytes: Uint8Array | ArrayBuffer): string {
  const view = bytes instanceof ArrayBuffer ? new Uint8Array(bytes) : bytes;
  return createHash("sha256").update(view).digest("hex");
}

/**
 * The published entry is a directory `<key>/` holding `state` and `meta.json`.
 * These helpers locate those files for tests that inspect or corrupt the cache,
 * without hard-coding the key.
 */
function entryDirs(dir: string): string[] {
  return readdirSync(dir)
    .filter((name) => !name.startsWith(".staging-"))
    .map((name) => join(dir, name))
    .filter((p) => {
      try {
        return statSync(p).isDirectory();
      } catch {
        return false;
      }
    });
}

function theEntryDir(dir: string): string {
  const dirs = entryDirs(dir);
  expect(dirs.length).toBe(1);
  return dirs[0] as string;
}

function statePath(dir: string): string {
  return join(theEntryDir(dir), "state");
}

function metaPath(dir: string): string {
  return join(theEntryDir(dir), "meta.json");
}

function stagingDirs(dir: string): string[] {
  return readdirSync(dir).filter((name) => name.startsWith(".staging-"));
}

describe("computeSnapshotKey", () => {
  it("is stable for the same inputs", () => {
    expect(computeSnapshotKey(inputs())).toBe(computeSnapshotKey(inputs()));
  });

  it("changes when any build input changes (boot, disk, bios, wasm, version)", () => {
    const base = computeSnapshotKey(inputs());
    expect(computeSnapshotKey(inputs({ bootFloppy: new Uint8Array([9]) }))).not.toBe(base);
    expect(computeSnapshotKey(inputs({ freshDisk: new Uint8Array([9]) }))).not.toBe(base);
    expect(computeSnapshotKey(inputs({ bios: new Uint8Array([9]) }))).not.toBe(base);
    expect(computeSnapshotKey(inputs({ vgaBios: new Uint8Array([9]) }))).not.toBe(base);
    expect(computeSnapshotKey(inputs({ wasm: new Uint8Array([9]) }))).not.toBe(base);
    expect(computeSnapshotKey(inputs({ examVersion: "v2" }))).not.toBe(base);
  });

  it("does not depend on the task id (the disk already encodes the task)", () => {
    // The disk bytes differ per task, so keying on the disk is enough; the id is
    // metadata only. Same build inputs, different id -> same key.
    expect(computeSnapshotKey(inputs({ taskId: "t2" }))).toBe(computeSnapshotKey(inputs()));
  });
});

describe("createSnapshotOperator: generate, persist, reuse", () => {
  it("generates once on a miss and reuses the persisted bytes on a hit", async () => {
    let generated = 0;
    const op = createSnapshotOperator({
      cacheDir,
      generate: async (ins) => {
        generated += 1;
        return fakeState(ins);
      },
    });

    const first = await op.obtain(inputs());
    const second = await op.obtain(inputs());

    expect(generated).toBe(1);
    expect(first.stateSha256).toBe(second.stateSha256);
    expect(new Uint8Array(first.state)).toEqual(new Uint8Array(second.state));
    expect(first.key).toBe(computeSnapshotKey(inputs()));
  });

  it("different build inputs generate and cache separate entries", async () => {
    let generated = 0;
    const op = createSnapshotOperator({
      cacheDir,
      generate: async (ins) => {
        generated += 1;
        return fakeState(ins);
      },
    });
    const a = await op.obtain(inputs());
    const b = await op.obtain(inputs({ freshDisk: new Uint8Array([7, 7, 7]) }));
    expect(generated).toBe(2);
    expect(a.key).not.toBe(b.key);
    expect(a.stateSha256).not.toBe(b.stateSha256);
  });

  it("records metadata with the format version, state hash and input hashes", async () => {
    const op = createSnapshotOperator({ cacheDir, generate: async (ins) => fakeState(ins) });
    const entry = await op.obtain(inputs());
    expect(entry.metadata.formatVersion).toBe(SNAPSHOT_FORMAT_VERSION);
    expect(entry.metadata.stateSha256).toBe(entry.stateSha256);
    expect(entry.metadata.key).toBe(entry.key);
    expect(entry.metadata.taskId).toBe("t1");
    expect(entry.metadata.examVersion).toBe("v1");
    expect(entry.metadata.inputs.bootFloppy).toBe(sha256Hex(inputs().bootFloppy));
    expect(entry.metadata.inputs.freshDisk).toBe(sha256Hex(inputs().freshDisk));
    expect(entry.metadata.inputs.wasm).toBe(sha256Hex(inputs().wasm));
  });
});

describe("determinism across independent operators on the same on-disk cache", () => {
  it("two independent operators return identical snapshotSha256 for the same stored snapshot", async () => {
    // First operator populates the cache.
    const opA = createSnapshotOperator({ cacheDir, generate: async (ins) => fakeState(ins) });
    const a = await opA.obtain(inputs());

    // A second, independent operator (a separate process in production) that
    // never generates: it must read the SAME persisted bytes and report the
    // same hash. If it regenerated it would be a bug, so generate throws.
    const opB = createSnapshotOperator({
      cacheDir,
      generate: async () => {
        throw new Error("second operator must not regenerate an existing snapshot");
      },
    });
    const b = await opB.obtain(inputs());

    expect(b.stateSha256).toBe(a.stateSha256);
    expect(new Uint8Array(b.state)).toEqual(new Uint8Array(a.state));
  });
});

describe("validation: a corrupted or mismatched cache entry is never trusted", () => {
  it("regenerates when the stored state no longer matches its recorded hash", async () => {
    let generated = 0;
    const op = createSnapshotOperator({
      cacheDir,
      generate: async (ins) => {
        generated += 1;
        return fakeState(ins);
      },
    });
    await op.obtain(inputs());
    expect(generated).toBe(1);

    // Corrupt the persisted state file so it no longer matches the metadata hash.
    writeFileSync(statePath(cacheDir), Buffer.from([0xde, 0xad]));

    const again = await op.obtain(inputs());
    expect(generated).toBe(2); // the corrupted entry was rejected and rebuilt
    expect(again.stateSha256).toBe(sha256Hex(fakeState(inputs())));
  });

  it("regenerates when the metadata records a different format version", async () => {
    let generated = 0;
    const op = createSnapshotOperator({
      cacheDir,
      generate: async (ins) => {
        generated += 1;
        return fakeState(ins);
      },
    });
    const first = await op.obtain(inputs());
    const mPath = metaPath(cacheDir);
    const meta = JSON.parse(readFileSync(mPath, "utf8"));
    meta.formatVersion = SNAPSHOT_FORMAT_VERSION + 1;
    writeFileSync(mPath, JSON.stringify(meta));

    const again = await op.obtain(inputs());
    expect(generated).toBe(2);
    expect(again.stateSha256).toBe(first.stateSha256);
  });

  it("regenerates when the metadata records different build-input hashes", async () => {
    let generated = 0;
    const op = createSnapshotOperator({
      cacheDir,
      generate: async (ins) => {
        generated += 1;
        return fakeState(ins);
      },
    });
    await op.obtain(inputs());
    const mPath = metaPath(cacheDir);
    const meta = JSON.parse(readFileSync(mPath, "utf8"));
    meta.inputs.freshDisk = "0".repeat(64);
    writeFileSync(mPath, JSON.stringify(meta));

    await op.obtain(inputs());
    expect(generated).toBe(2);
  });

  it("regenerates when the metadata file is missing", async () => {
    let generated = 0;
    const op = createSnapshotOperator({
      cacheDir,
      generate: async (ins) => {
        generated += 1;
        return fakeState(ins);
      },
    });
    await op.obtain(inputs());
    rmSync(metaPath(cacheDir));
    await op.obtain(inputs());
    expect(generated).toBe(2);
  });

  it("regenerates when the published entry directory is incomplete (state present, metadata gone)", async () => {
    let generated = 0;
    const op = createSnapshotOperator({
      cacheDir,
      generate: async (ins) => {
        generated += 1;
        return fakeState(ins);
      },
    });
    const first = await op.obtain(inputs());
    // Delete only the metadata so the entry directory is incomplete.
    rmSync(metaPath(cacheDir));
    const again = await op.obtain(inputs());
    expect(generated).toBe(2);
    expect(again.stateSha256).toBe(first.stateSha256);
  });
});

describe("safe concurrent writers", () => {
  it("many operators racing to generate the same key converge to one stored snapshot", async () => {
    let generated = 0;
    const makeOp = () =>
      createSnapshotOperator({
        cacheDir,
        generate: async (ins) => {
          generated += 1;
          // A little delay to widen the race window.
          await new Promise((r) => setTimeout(r, 5));
          return fakeState(ins);
        },
      });

    const ops = Array.from({ length: 8 }, () => makeOp());
    const results = await Promise.all(ops.map((op) => op.obtain(inputs())));

    // Every racer ends up with the same bytes and the same hash.
    const hashes = new Set(results.map((r) => r.stateSha256));
    expect(hashes.size).toBe(1);

    // Exactly one published entry directory survives for this key, holding both
    // files; no half-written staging directories leak into the cache.
    expect(entryDirs(cacheDir).length).toBe(1);
    const dir = theEntryDir(cacheDir);
    expect(existsSync(join(dir, "state"))).toBe(true);
    expect(existsSync(join(dir, "meta.json"))).toBe(true);
    expect(stagingDirs(cacheDir).length).toBe(0);
    // Generation may have run more than once under the race, but the cache is
    // consistent and the bytes agree.
    expect(generated).toBeGreaterThanOrEqual(1);
  });

  // The production regression: fresh v86 boots are NOT byte-identical. Four
  // independent operators (standing in for four separate stdio server processes
  // sharing one empty cache) each generate DIFFERENT bytes for the same key.
  // The fix must still publish exactly one snapshot and hand every contender the
  // winner's bytes, so every session reports the same stored hash. The old
  // last-writer-wins file rename produced a different header hash per process
  // with only one cache key; this proves it no longer can.
  it("contenders that generate DIFFERENT bytes still all receive the one winner's bytes and hash", async () => {
    let generated = 0;
    // Each operator is given a distinct marker so its generated state is unique.
    const makeOp = (marker: number) =>
      createSnapshotOperator({
        cacheDir,
        generate: async (ins) => {
          generated += 1;
          // Widen the race window so contenders truly overlap.
          await new Promise((r) => setTimeout(r, 3 + (marker % 3)));
          // Deliberately different bytes per contender, same length and key.
          const base = new Uint8Array(fakeState(ins));
          const unique = new Uint8Array(base.length + 1);
          unique.set(base, 0);
          unique[base.length] = marker & 0xff;
          return unique.buffer;
        },
      });

    const ops = [makeOp(0x10), makeOp(0x20), makeOp(0x30), makeOp(0x40)];
    const results = await Promise.all(ops.map((op) => op.obtain(inputs())));

    // All four sessions receive the same stored bytes and the same hash, even
    // though each generated distinct bytes.
    const hashes = new Set(results.map((r) => r.stateSha256));
    expect(hashes.size).toBe(1);
    const firstBytes = new Uint8Array(results[0]!.state);
    for (const r of results) {
      expect(new Uint8Array(r.state)).toEqual(firstBytes);
      expect(r.stateSha256).toBe(sha256Hex(firstBytes));
    }

    // The published hash matches one contender's own generated bytes (the
    // winner's), proving losers adopted a real published snapshot rather than a
    // merge or their own bytes.
    const winnerHash = results[0]!.stateSha256;
    const candidateHashes = [0x10, 0x20, 0x30, 0x40].map((m) => {
      const base = new Uint8Array(fakeState(inputs()));
      const unique = new Uint8Array(base.length + 1);
      unique.set(base, 0);
      unique[base.length] = m & 0xff;
      return sha256Hex(unique);
    });
    expect(candidateHashes).toContain(winnerHash);

    // Exactly one published entry directory survives; no staging leaks.
    expect(entryDirs(cacheDir).length).toBe(1);
    expect(stagingDirs(cacheDir).length).toBe(0);

    // A fifth, independent operator that refuses to generate must read back the
    // same published hash — the cross-process read path agrees.
    const reader = createSnapshotOperator({
      cacheDir,
      generate: async () => {
        throw new Error("a published snapshot must never be regenerated");
      },
    });
    const readBack = await reader.obtain(inputs());
    expect(readBack.stateSha256).toBe(winnerHash);
    expect(new Uint8Array(readBack.state)).toEqual(firstBytes);
    expect(generated).toBeGreaterThanOrEqual(1);
  });

  it("a valid published entry is never replaced by a later contender with different bytes", async () => {
    // First operator publishes with one set of bytes.
    const opA = createSnapshotOperator({ cacheDir, generate: async (ins) => fakeState(ins) });
    const a = await opA.obtain(inputs());

    // A second operator that would generate DIFFERENT bytes must not clobber the
    // valid published entry; it reads the existing one. It should not even need
    // to generate, but even if it did, the published bytes stay A's.
    const opB = createSnapshotOperator({
      cacheDir,
      generate: async (ins) => {
        const base = new Uint8Array(fakeState(ins));
        const unique = new Uint8Array(base.length + 1);
        unique.set(base, 0);
        unique[base.length] = 0x99;
        return unique.buffer;
      },
    });
    const b = await opB.obtain(inputs());

    expect(b.stateSha256).toBe(a.stateSha256);
    expect(new Uint8Array(b.state)).toEqual(new Uint8Array(a.state));
    expect(entryDirs(cacheDir).length).toBe(1);
  });
});

// The genuine cross-process regression. Four separate Node processes (real OS
// processes, not Promises) share one empty cache and each generate DIFFERENT
// bytes for the same key — exactly the production cold-cache scenario. The OS
// atomic directory rename is the single publication point, so all four must
// print the same stored hash. This is @slow because it spawns processes.
describe("cross-process publication (@slow)", () => {
  it("@slow four separate processes with different bytes all receive the one stored hash", async () => {
    const worker = fileURLToPath(new URL("./helpers/snapshot-race-worker.ts", import.meta.url));
    const tsxBin = fileURLToPath(new URL("../../../node_modules/tsx/dist/cli.mjs", import.meta.url));
    const markers = [0x11, 0x22, 0x33, 0x44];

    // Launch all four at once against the one empty cache so they truly race,
    // then collect each process's printed hash.
    const runWorker = (m: number): Promise<string> =>
      new Promise((resolve, reject) => {
        execFile(
          process.execPath,
          [tsxBin, worker, cacheDir, String(m)],
          { encoding: "utf8", timeout: 60000 },
          (err, stdout, stderr) => {
            if (err) {
              reject(new Error(`worker ${m} failed: ${stderr || err.message}`));
              return;
            }
            resolve(stdout.trim());
          },
        );
      });

    const children = await Promise.all(markers.map((m) => runWorker(m)));

    const hashes = new Set(children);
    expect(hashes.size).toBe(1);

    // A single published entry directory survives; no staging leaks.
    expect(entryDirs(cacheDir).length).toBe(1);
    expect(stagingDirs(cacheDir).length).toBe(0);

    // The surviving bytes are one real contender's bytes (the winner's): its
    // hash matches a marker-stamped candidate, not a merge.
    const published = [...hashes][0] as string;
    const candidates = markers.map((m) =>
      sha256Hex(new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd, m])),
    );
    expect(candidates).toContain(published);
  });
});
