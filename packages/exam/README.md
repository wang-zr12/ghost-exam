# @ghost-exam/exam

Task loader, disk builder, graders, moments detector and reference solutions.
Isomorphic: no Node built-ins outside `src/node/`.

This slice (WP3, contracts-independent) ships:

- **Seed inventory** (`src/seed.ts`) - the 24 records from the copy deck, prices
  in integer cents. Source of truth for the starting `INVENT.DAT`.
- **`INVENT.DAT` format** (`src/invent-dat.ts`) - the canonical `NAME,QTY,PRICE`
  serializer/parser the ACME program matches.
- **B: disk builder** (`src/disk-builder.ts`) - assembles the 1.44 MB FAT12
  exam floppy deterministically from the program, the seed, the bwBASIC
  binaries and a task's fixtures.
- **Node asset loader** (`src/node/load-assets.ts`) - reads the binaries and the
  program from disk; the only module that touches the filesystem.

Graders, the moments detector, task files and verdicts wait for the contracts
package and are not in this slice.

## fat12 is injected

`@ghost-exam/fat12` owns the FAT12 bytes. During the parallel build the disk
builder accepts fat12's `buildImage` as a parameter instead of importing it, so
this package stays independent:

```ts
import { buildExamDisk } from "@ghost-exam/exam";
import { buildImage } from "@ghost-exam/fat12"; // wired at integration

const image = buildExamDisk(buildImage, {
  taskId: "t1",
  binaries,   // from loadRuntimeBinaries()
  program,    // from loadAcmeProgram()
  // inventDat defaults to the seed; fixtures optional
});
```

The shared fat12 API is declared locally in `src/fat12-api.ts` and must match
the real package's exports exactly.

## Determinism

Identical inputs produce identical bytes:

- every file gets the same fixed DOS timestamp (`EXAM_EPOCH`, 31 Oct 1991
  23:47:00 UTC);
- fixtures are sorted by path, so insertion order does not matter;
- fat12's `buildImage` is deterministic by contract.

This matters for freezing: `exam/v1.0.lock.json` stores the SHA-256 of each
task's disk image, so the build must be reproducible.

## Tests

```
npx vitest run packages/exam
PBT_RUNS=1000 npx vitest run packages/exam   # heavier property runs
```
