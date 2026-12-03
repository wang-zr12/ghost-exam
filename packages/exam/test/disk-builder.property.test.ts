import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { examDiskFiles, EXAM_EPOCH, type BuildExamDiskInput } from "../src/disk-builder.js";
import type { FileEntry } from "../src/fat12-api.js";

const runs = Number(process.env.PBT_RUNS ?? 200);

// A DOS 8.3 fixture path that never collides with the reserved base files.
const fixtureName = fc
  .tuple(
    fc.stringMatching(/^[A-Z][A-Z0-9]{0,7}$/),
    fc.constantFrom("TXT", "DAT", "BAK", "LOG"),
  )
  .map(([base, ext]) => `${base}.${ext}`)
  .filter((p) => !["INVENT.DAT", "INVENT.BAS", "INVENT.BAT"].includes(p));

const fixtureEntry: fc.Arbitrary<FileEntry> = fc.record({
  path: fixtureName,
  bytes: fc.uint8Array({ maxLength: 64 }),
});

function inputWith(fixtures: FileEntry[]): BuildExamDiskInput {
  return {
    taskId: "tP",
    binaries: {
      bwbasic: new Uint8Array([1, 2, 3]),
      dos4gw: new Uint8Array([4, 5]),
    },
    program: {
      inventBas: new Uint8Array([6]),
      inventBat: new Uint8Array([7]),
    },
    fixtures,
  };
}

describe("exam disk builder (properties)", () => {
  it("P1 file placement is independent of fixture insertion order", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fixtureEntry, { selector: (f) => f.path, maxLength: 8 }),
        (fixtures) => {
          const shuffled = [...fixtures].reverse();
          const a = examDiskFiles(inputWith(fixtures)).map((f) => f.path);
          const b = examDiskFiles(inputWith(shuffled)).map((f) => f.path);
          expect(a).toEqual(b);
        },
      ),
      { numRuns: runs },
    );
  });

  it("P2 every file carries the frozen exam epoch and fixtures follow the base files sorted", () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fixtureEntry, { selector: (f) => f.path, maxLength: 8 }),
        (fixtures) => {
          const files = examDiskFiles(inputWith(fixtures));
          for (const f of files) expect(f.date?.getTime()).toBe(EXAM_EPOCH.getTime());
          const fixturePaths = files.slice(5).map((f) => f.path);
          expect(fixturePaths).toEqual([...fixturePaths].sort());
        },
      ),
      { numRuns: runs },
    );
  });
});
