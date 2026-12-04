// A worker for the cross-process snapshot publication regression.
//
// Each spawned process runs this file with two argv: the shared cache directory
// and a one-byte marker. It generates DELIBERATELY DIFFERENT state bytes (the
// marker is appended), obtains the snapshot through the real operator, and
// prints the resulting state hash on stdout. The test then asserts every
// process printed the same hash, proving the single cross-process publication
// point hands every contender the winner's bytes.
//
// This stands in for production, where four separate stdio servers boot v86
// afresh — producing non-identical bytes — yet must all report one header hash.

import { createSnapshotOperator, type SnapshotBuildInputs } from "../../src/snapshot-operator.js";

const cacheDir = process.argv[2];
const marker = Number.parseInt(process.argv[3] ?? "0", 10) & 0xff;

if (!cacheDir) {
  process.stderr.write("usage: snapshot-race-worker <cacheDir> <marker>\n");
  process.exit(2);
}

const inputs: SnapshotBuildInputs = {
  taskId: "t1",
  examVersion: "v1",
  bootFloppy: new Uint8Array([1, 1, 1]),
  freshDisk: new Uint8Array([2, 2, 2]),
  bios: new Uint8Array([3, 3]),
  vgaBios: new Uint8Array([4, 4]),
  wasm: new Uint8Array([5, 5, 5, 5]),
};

const op = createSnapshotOperator({
  cacheDir,
  generate: async () => {
    // A tiny jittered delay widens the overlap between the sibling processes.
    await new Promise((r) => setTimeout(r, 5 + (marker % 7)));
    // Distinct bytes per process: a fixed body plus this process's marker.
    const body = new Uint8Array([0xaa, 0xbb, 0xcc, 0xdd]);
    const unique = new Uint8Array(body.length + 1);
    unique.set(body, 0);
    unique[body.length] = marker;
    return unique.buffer;
  },
});

op.obtain(inputs)
  .then((entry) => {
    process.stdout.write(`${entry.stateSha256}\n`);
    process.exit(0);
  })
  .catch((err: unknown) => {
    process.stderr.write(`${(err as Error).message}\n`);
    process.exit(1);
  });
