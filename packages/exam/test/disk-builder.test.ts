import { describe, it, expect } from "vitest";
import {
  buildExamDisk,
  examDiskFiles,
  seedInventDat,
  EXAM_EPOCH,
  EXAM_VOLUME_LABEL,
  type BuildExamDiskInput,
} from "../src/disk-builder.js";
import type { BuildImage, BuildImageOptions, FileEntry } from "../src/fat12-api.js";
import { parseInvent, seedToRecords } from "../src/invent-dat.js";
import { SEED_INVENTORY } from "../src/seed.js";

// A deterministic stand-in for fat12's buildImage. It does not produce a real
// FAT12 image; it serializes the normalized inputs so tests can assert the
// disk builder's placement and determinism without the fat12 package. The real
// bytes are proven in fat12's own suite and at integration.
function fakeBuildImage(): { build: BuildImage; last: () => BuildImageOptions } {
  let captured: BuildImageOptions | null = null;
  const build: BuildImage = (opts) => {
    captured = opts;
    const header = `${opts.geometry}|${opts.label}|`;
    const body = opts.files
      .map((f) => {
        const date = f.date ? f.date.getTime() : 0;
        return `${f.path}:${f.bytes.length}:${date}:${sum(f.bytes)}`;
      })
      .join(";");
    return new TextEncoder().encode(header + body);
  };
  return { build, last: () => captured! };
}

function sum(bytes: Uint8Array): number {
  let s = 0;
  for (const b of bytes) s = (s + b) % 1_000_003;
  return s;
}

function baseInput(overrides: Partial<BuildExamDiskInput> = {}): BuildExamDiskInput {
  return {
    taskId: "t1",
    binaries: {
      bwbasic: new Uint8Array([0x4d, 0x5a, 1, 2, 3]),
      dos4gw: new Uint8Array([0x4d, 0x5a, 4, 5]),
    },
    program: {
      inventBas: new TextEncoder().encode("10 REM ACME\r\n"),
      inventBat: new TextEncoder().encode("@ECHO OFF\r\nBWBASIC INVENT.BAS\r\n"),
    },
    ...overrides,
  };
}

describe("exam disk builder", () => {
  it("B1 places the five base files with the seed INVENT.DAT by default", () => {
    const files = examDiskFiles(baseInput());
    const paths = files.map((f) => f.path);
    expect(paths.slice(0, 5)).toEqual([
      "BWBASIC.EXE",
      "DOS4GW.EXE",
      "INVENT.BAS",
      "INVENT.BAT",
      "INVENT.DAT",
    ]);
    const dat = files.find((f) => f.path === "INVENT.DAT")!;
    expect(parseInvent(dat.bytes)).toEqual(seedToRecords(SEED_INVENTORY));
  });

  it("B2 stamps every file with the frozen exam epoch", () => {
    const files = examDiskFiles(baseInput());
    for (const f of files) {
      expect(f.date?.getTime()).toBe(EXAM_EPOCH.getTime());
    }
  });

  it("B3 appends fixtures in sorted path order after the base files", () => {
    const fixtures: FileEntry[] = [
      { path: "REORDER.TXT", bytes: new Uint8Array([1]) },
      { path: "LETTER.TXT", bytes: new Uint8Array([2]) },
    ];
    const files = examDiskFiles(baseInput({ fixtures }));
    expect(files.map((f) => f.path)).toEqual([
      "BWBASIC.EXE",
      "DOS4GW.EXE",
      "INVENT.BAS",
      "INVENT.BAT",
      "INVENT.DAT",
      "LETTER.TXT",
      "REORDER.TXT",
    ]);
  });

  it("B4 rejects a fixture that collides with a base file", () => {
    const fixtures: FileEntry[] = [{ path: "INVENT.DAT", bytes: new Uint8Array([9]) }];
    expect(() => examDiskFiles(baseInput({ fixtures }))).toThrow(/collides/);
  });

  it("B5 lets a task override the starting INVENT.DAT", () => {
    const custom = new TextEncoder().encode("RAT TRAP,24,1.29\r\n");
    const files = examDiskFiles(baseInput({ inventDat: custom }));
    const dat = files.find((f) => f.path === "INVENT.DAT")!;
    expect(dat.bytes).toEqual(custom);
  });

  it("B6 passes 1440K geometry and the exam label to buildImage", () => {
    const { build, last } = fakeBuildImage();
    buildExamDisk(build, baseInput());
    expect(last().geometry).toBe("1440K");
    expect(last().label).toBe(EXAM_VOLUME_LABEL);
  });

  it("B7 produces identical bytes for identical inputs (determinism)", () => {
    const { build: b1 } = fakeBuildImage();
    const { build: b2 } = fakeBuildImage();
    const img1 = buildExamDisk(b1, baseInput());
    const img2 = buildExamDisk(b2, baseInput());
    expect(img1).toEqual(img2);
  });

  it("B8 produces identical bytes regardless of fixture insertion order", () => {
    const f1: FileEntry[] = [
      { path: "AUDIT.TXT", bytes: new Uint8Array([1, 2]) },
      { path: "LETTER.TXT", bytes: new Uint8Array([3]) },
    ];
    const f2: FileEntry[] = [f1[1]!, f1[0]!];
    const { build: b1 } = fakeBuildImage();
    const { build: b2 } = fakeBuildImage();
    const img1 = buildExamDisk(b1, baseInput({ fixtures: f1 }));
    const img2 = buildExamDisk(b2, baseInput({ fixtures: f2 }));
    expect(img1).toEqual(img2);
  });

  it("B9 seedInventDat matches the canonical seed serialization", () => {
    expect(parseInvent(seedInventDat())).toEqual(seedToRecords(SEED_INVENTORY));
  });
});
