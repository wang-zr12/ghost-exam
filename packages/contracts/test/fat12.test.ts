import { describe, expect, it } from "vitest";

import type {
  BuildImage,
  BuildImageOptions,
  FileEntry,
  Geometry,
  ReadImage,
  ReadImageResult,
  RewriteImage,
  RewriteImageOps,
} from "../src/fat12.js";

// The FAT12 interface in contracts is types and function signatures only, with
// no concrete implementation and no runtime FAT12 logic (R12.1). These tests
// are type-level: a dummy implementation conforms to each signature and
// compiles, which is the assertion. Running them also proves the module loads
// with no side effects.

describe("FAT12 interface (R12)", () => {
  // R12.2: a conforming BuildImage handles both 720K and 1.44M geometries.
  it("R12.2 BuildImage signature covers 720K and 1.44M", () => {
    const build: BuildImage = (opts: BuildImageOptions): Uint8Array =>
      new Uint8Array(opts.files.length);

    const geometries: Geometry[] = ["720K", "1440K"];
    for (const geometry of geometries) {
      const options: BuildImageOptions = {
        geometry,
        label: "GHOSTEXAM",
        files: [{ path: "INVENT.DAT", bytes: new Uint8Array([1, 2, 3]) }],
      };
      expect(build(options)).toBeInstanceOf(Uint8Array);
    }
  });

  // R12.3: ReadImage returns the list of files with their bytes plus freeBytes.
  it("R12.3 ReadImage returns a file list with bytes", () => {
    const sample: FileEntry = { path: "INVENT.DAT", bytes: new Uint8Array([9]) };
    const read: ReadImage = (bytes: Uint8Array): ReadImageResult => ({
      files: [{ path: sample.path, bytes: sample.bytes }],
      freeBytes: bytes.length,
    });

    const result = read(new Uint8Array(16));
    expect(result.files[0]?.path).toBe("INVENT.DAT");
    expect(result.files[0]?.bytes).toBeInstanceOf(Uint8Array);
    expect(result.freeBytes).toBe(16);
  });

  // R12.4: RewriteImage takes image bytes plus ops and returns image bytes.
  it("R12.4 RewriteImage signature takes bytes and ops", () => {
    const rewrite: RewriteImage = (
      bytes: Uint8Array,
      _ops: RewriteImageOps,
    ): Uint8Array => bytes;

    const ops: RewriteImageOps = {
      replace: [{ path: "INVENT.DAT", bytes: new Uint8Array([1]) }],
      remove: ["OLD.TXT"],
      add: [{ path: "NEW.TXT", bytes: new Uint8Array([2]) }],
    };
    expect(rewrite(new Uint8Array([7]), ops)).toBeInstanceOf(Uint8Array);
  });

  // R12.5: no file-level or record-level read signature exists. The module
  // exports only the three image signatures; there is no `readFile`/
  // `readRecords`. Imports of such names fail to type-check, so this test
  // scans the source to assert they are absent.
  it("R12.5 provides no readFile/readRecords signature", async () => {
    const fs = await import("node:fs/promises");
    const url = new URL("../src/fat12.ts", import.meta.url);
    const source = await fs.readFile(url, "utf8");
    expect(source).not.toMatch(/\breadFile\b/);
    expect(source).not.toMatch(/\breadRecords\b/);
  });
});
