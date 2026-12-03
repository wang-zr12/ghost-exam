import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { buildImage, readImage, rewriteImage } from "../src/index.js";
import { isValidPath } from "../src/name.js";
import {
  GEOMETRY_1440K,
  GEOMETRY_720K,
  type DiskGeometry,
  bytesPerCluster,
  dataClusterCount,
} from "../src/geometry.js";
import type { FileEntry, Geometry } from "../src/types.js";

// Default runs: 200 in CI, 1000 locally via PBT_RUNS.
const NUM_RUNS = Number(process.env.PBT_RUNS ?? "200");

// ---------------------------------------------------------------------------
// Arbitraries
// ---------------------------------------------------------------------------

// Legal 8.3 characters, excluding "." (the separator) and reserved bytes.
const NAME_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-!#$%&'()@^{}~";

const baseArb = fc.string({ unit: fc.constantFrom(...NAME_CHARS), minLength: 1, maxLength: 8 });
const extArb = fc.string({ unit: fc.constantFrom(...NAME_CHARS), minLength: 0, maxLength: 3 });
const componentArb = fc
  .tuple(baseArb, extArb)
  .map(([b, e]) => (e.length > 0 ? `${b}.${e}` : b))
  // avoid a leading 0xE5 byte and the reserved dot names
  .filter((c) => c.charCodeAt(0) !== 0xe5 && c !== "." && c !== "..");

const pathArb = fc
  .array(componentArb, { minLength: 1, maxLength: 3 })
  .map((parts) => parts.join("/"));

const bytesArb = fc.uint8Array({ minLength: 0, maxLength: 1200 }).map((a) => new Uint8Array(a));

/** A set of files with distinct paths (so no path collides). */
function distinctFiles(max: number): fc.Arbitrary<FileEntry[]> {
  return fc
    .array(fc.record({ path: pathArb, bytes: bytesArb }), { minLength: 0, maxLength: max })
    .map((files) => {
      const seen = new Set<string>();
      const dirs = new Set<string>();
      const out: FileEntry[] = [];
      for (const f of files) {
        if (seen.has(f.path)) continue;
        // reject a path that would be both a file and a directory prefix
        const parts = f.path.split("/");
        let bad = false;
        for (let i = 1; i < parts.length; i++) {
          if (seen.has(parts.slice(0, i).join("/"))) {
            bad = true;
            break;
          }
        }
        if (dirs.has(f.path)) bad = true;
        if (bad) continue;
        for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
        seen.add(f.path);
        out.push(f);
      }
      return out;
    });
}

const geometryArb: fc.Arbitrary<Geometry> = fc.constantFrom("720K", "1440K");

function sortByPath(files: FileEntry[]): FileEntry[] {
  return [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
}

function sameContents(a: FileEntry[], b: FileEntry[]): void {
  const ma = sortByPath(a);
  const mb = sortByPath(b);
  expect(ma.map((f) => f.path)).toEqual(mb.map((f) => f.path));
  for (let i = 0; i < ma.length; i++) {
    expect(ma[i]!.bytes).toEqual(mb[i]!.bytes);
  }
}

/** Fast byte-equality for large images (vitest toEqual is slow on big arrays). */
function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** Total data bytes a set of files occupies (rounded up to clusters). */
function occupiedBytes(files: FileEntry[], g: DiskGeometry): number {
  const cpc = bytesPerCluster(g);
  let clusters = 0;
  // files
  for (const f of files) {
    clusters += f.bytes.length === 0 ? 0 : Math.ceil(f.bytes.length / cpc);
  }
  // subdirectories: each distinct directory path costs at least one cluster
  const dirs = new Set<string>();
  for (const f of files) {
    const parts = f.path.split("/");
    for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join("/"));
  }
  clusters += dirs.size; // one cluster each is enough for these small dirs
  return clusters * cpc;
}

// ---------------------------------------------------------------------------
// Properties
// ---------------------------------------------------------------------------

describe("property: build/read round trip (P1)", () => {
  it("P1.1 round-trips arbitrary files on both geometries", () => {
    fc.assert(
      fc.property(geometryArb, distinctFiles(12), (geometry, files) => {
        const img = buildImage({ geometry, label: "EXAM", files });
        const read = readImage(img);
        sameContents(read.files, files);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P1.2 returns files in deterministic order independent of input order", () => {
    fc.assert(
      fc.property(geometryArb, distinctFiles(10), (geometry, files) => {
        const a = readImage(buildImage({ geometry, files }));
        const b = readImage(buildImage({ geometry, files: [...files].reverse() }));
        expect(a.files.map((f) => f.path)).toEqual(b.files.map((f) => f.path));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P1.3 produces byte-identical images for the same inputs", () => {
    fc.assert(
      fc.property(geometryArb, distinctFiles(10), (geometry, files) => {
        const a = buildImage({ geometry, label: "EXAM", files });
        const b = buildImage({ geometry, label: "EXAM", files });
        expect(bytesEqual(a, b)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("property: free space (P2)", () => {
  it("P2.1 free space + occupied space never exceeds the data region", () => {
    fc.assert(
      fc.property(geometryArb, distinctFiles(12), (geometry, files) => {
        const g = geometry === "720K" ? GEOMETRY_720K : GEOMETRY_1440K;
        const total = dataClusterCount(g) * bytesPerCluster(g);
        const { freeBytes } = readImage(buildImage({ geometry, files }));
        expect(freeBytes).toBeGreaterThanOrEqual(0);
        expect(freeBytes).toBeLessThanOrEqual(total);
        // free == total - occupied (occupied counts files and directory clusters)
        expect(freeBytes).toBe(total - occupiedBytes(files, g));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P2.2 free space is a whole number of clusters", () => {
    fc.assert(
      fc.property(geometryArb, distinctFiles(12), (geometry, files) => {
        const g = geometry === "720K" ? GEOMETRY_720K : GEOMETRY_1440K;
        const { freeBytes } = readImage(buildImage({ geometry, files }));
        expect(freeBytes % bytesPerCluster(g)).toBe(0);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("property: invalid names (P3)", () => {
  const invalidComponentArb = fc.oneof(
    fc.constant(""),
    fc.constant("."),
    fc.constant(".."),
    baseArb.map((b) => b.toLowerCase()).filter((b) => b !== b.toUpperCase()), // lower-case
    baseArb.map((b) => `${b}X`.padEnd(9, "Z")).map((b) => b.slice(0, 9)), // 9 chars
    fc.constantFrom("A*B.TXT", "A?.TXT", "A:B.TXT", "A|B", "A<B", 'A"B', "A B.TXT"),
    fc.constant("A.B.C"), // two dots
    extArb.map((e) => `NAME.${e}LONG`), // 4+ char extension
  );

  it("P3.1 buildImage rejects any invalid path", () => {
    fc.assert(
      fc.property(invalidComponentArb, (bad) => {
        fc.pre(!isValidPath(bad));
        expect(() => buildImage({ geometry: "720K", files: [{ path: bad, bytes: new Uint8Array(1) }] })).toThrow();
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P3.2 every path buildImage accepts is reported valid and round-trips", () => {
    fc.assert(
      fc.property(pathArb, (path) => {
        expect(isValidPath(path)).toBe(true);
        const img = buildImage({ geometry: "720K", files: [{ path, bytes: new Uint8Array([1, 2, 3]) }] });
        const got = readImage(img).files;
        expect(got.map((f) => f.path)).toContain(path);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P3.3 absolute and backslash paths are always invalid", () => {
    fc.assert(
      fc.property(pathArb, (p) => {
        expect(isValidPath(`/${p}`)).toBe(false);
        expect(isValidPath(`\\${p}`)).toBe(false);
        if (p.includes("/")) {
          expect(isValidPath(p.replace(/\//g, "\\"))).toBe(false);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("property: preserved boot sector (P4)", () => {
  const bootArb = fc.uint8Array({ minLength: 512, maxLength: 512 }).map((a) => {
    const b = new Uint8Array(a);
    // keep a valid JMP so it reads as a boot sector
    b[0] = 0xeb;
    b[1] = 0x3c;
    b[2] = 0x90;
    b[510] = 0x55;
    b[511] = 0xaa;
    return b;
  });

  it("P4.1 rewrite preserves the whole boot sector byte for byte", () => {
    fc.assert(
      fc.property(geometryArb, distinctFiles(6), bootArb, distinctFiles(3), (geometry, files, boot, added) => {
        const img = buildImage({ geometry, label: "EXAM", files, bootSector: boot });
        // Only add files whose paths don't collide with existing ones.
        const existing = new Set(files.map((f) => f.path));
        const toAdd = added.filter((f) => !existing.has(f.path));
        const rw = rewriteImage(img, { add: toAdd });
        expect(bytesEqual(rw.subarray(0, 512), img.subarray(0, 512))).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("P4.2 rewrite keeps all non-removed files intact", () => {
    fc.assert(
      fc.property(geometryArb, distinctFiles(8), (geometry, files) => {
        fc.pre(files.length >= 1);
        const img = buildImage({ geometry, files });
        const removed = files[0]!.path;
        const rw = rewriteImage(img, { remove: [removed] });
        const got = readImage(rw).files;
        expect(got.map((f) => f.path)).not.toContain(removed);
        sameContents(got, files.filter((f) => f.path !== removed));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
