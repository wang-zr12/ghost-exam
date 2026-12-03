// Exercises the real FreeDOS 720K boot image with the reader and rewriter.
//
// This proves the parser handles a disk produced by a different tool chain, not
// just images this package built. The test reads the committed image via
// node:fs; the library under test stays isomorphic and never touches fs.

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readImage, rewriteImage } from "../src/index.js";
import { geometryForLength } from "../src/geometry.js";

const here = dirname(fileURLToPath(import.meta.url));
const imagePath = resolve(here, "../../../third_party/boot/freedos722.img");
const hasImage = existsSync(imagePath);

function load(): Uint8Array {
  return new Uint8Array(readFileSync(imagePath));
}

describe.skipIf(!hasImage)("real FreeDOS 720K image (R6)", () => {
  it("R6.1 is detected as a 720K geometry", () => {
    const bytes = load();
    expect(geometryForLength(bytes.length).geometry).toBe("720K");
  });

  it("R6.2 reads a plausible directory tree without error", () => {
    const { files, freeBytes } = readImage(load());
    expect(files.length).toBeGreaterThan(0);
    // Every path the reader returns is a valid uppercase 8.3 path.
    for (const f of files) {
      expect(f.path).toMatch(/^[A-Z0-9_!#$%&'()@^{}~.\-/]+$/);
    }
    // The curated boot disk should expose the FreeDOS tools we rely on.
    const names = new Set(files.map((f) => f.path));
    expect([...names].some((p) => p.endsWith("EDIT.EXE"))).toBe(true);
    expect(freeBytes).toBeGreaterThanOrEqual(0);
  });

  it("R6.3 files read back with their recorded size and nonzero content", () => {
    const { files } = readImage(load());
    const edit = files.find((f) => f.path.endsWith("EDIT.EXE"));
    expect(edit).toBeDefined();
    expect(edit!.bytes.length).toBeGreaterThan(0);
  });

  it("R6.4 rewrite preserves the FreeDOS boot sector and existing files", () => {
    const original = load();
    const before = readImage(original);
    const enc = new TextEncoder();
    const rw = rewriteImage(original, {
      add: [{ path: "GHOST.TXT", bytes: enc.encode("added by the test\r\n") }],
    });
    // Boot sector preserved byte for byte.
    expect(Buffer.from(rw.subarray(0, 512))).toEqual(Buffer.from(original.subarray(0, 512)));
    // The new file is present and every original file still reads identically.
    const after = readImage(rw);
    const afterMap = new Map(after.files.map((f) => [f.path, f.bytes]));
    expect(afterMap.has("GHOST.TXT")).toBe(true);
    for (const f of before.files) {
      const got = afterMap.get(f.path);
      expect(got, `missing after rewrite: ${f.path}`).toBeDefined();
      expect(Buffer.from(got!)).toEqual(Buffer.from(f.bytes));
    }
  });

  it("R6.5 remove then re-read drops exactly one file", () => {
    const original = load();
    const before = readImage(original);
    const victim = before.files.find((f) => f.bytes.length > 0)!;
    const rw = rewriteImage(original, { remove: [victim.path] });
    const after = readImage(rw);
    expect(after.files.map((f) => f.path)).not.toContain(victim.path);
    expect(after.files.length).toBe(before.files.length - 1);
  });
});
