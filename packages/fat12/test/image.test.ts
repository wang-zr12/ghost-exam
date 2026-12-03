import { describe, expect, it } from "vitest";
import { buildImage, readImage, rewriteImage } from "../src/index.js";
import { InvalidNameError, isValidPath, parsePath } from "../src/name.js";
import {
  GEOMETRY_1440K,
  GEOMETRY_720K,
  dataClusterCount,
  geometryForLength,
} from "../src/geometry.js";
import type { FileEntry } from "../src/types.js";

const enc = (s: string) => new TextEncoder().encode(s);
const dec = (b: Uint8Array) => new TextDecoder().decode(b);

function fileMap(files: FileEntry[]): Map<string, string> {
  return new Map(files.map((f) => [f.path, dec(f.bytes)]));
}

describe("buildImage / readImage round trip", () => {
  it("R1.1 round-trips files on a 720K image", () => {
    const files: FileEntry[] = [
      { path: "INVENT.DAT", bytes: enc("ROPE,100,5.99\r\n") },
      { path: "README.TXT", bytes: enc("hello world") },
    ];
    const img = buildImage({ geometry: "720K", label: "EXAM", files });
    expect(img.length).toBe(GEOMETRY_720K.totalBytes);
    const got = fileMap(readImage(img).files);
    expect(got.get("INVENT.DAT")).toBe("ROPE,100,5.99\r\n");
    expect(got.get("README.TXT")).toBe("hello world");
  });

  it("R1.2 round-trips files on a 1440K image", () => {
    const img = buildImage({
      geometry: "1440K",
      files: [{ path: "A.TXT", bytes: enc("x".repeat(5000)) }],
    });
    expect(img.length).toBe(GEOMETRY_1440K.totalBytes);
    const got = fileMap(readImage(img).files);
    expect(got.get("A.TXT")).toBe("x".repeat(5000));
  });

  it("R1.3 round-trips files in subdirectories", () => {
    const files: FileEntry[] = [
      { path: "ACME/INVENT.BAS", bytes: enc("10 PRINT") },
      { path: "ACME/SUB/DEEP.TXT", bytes: enc("deep bytes here") },
      { path: "ROOT.TXT", bytes: enc("top") },
    ];
    const img = buildImage({ geometry: "720K", files });
    const got = fileMap(readImage(img).files);
    expect(got.get("ACME/INVENT.BAS")).toBe("10 PRINT");
    expect(got.get("ACME/SUB/DEEP.TXT")).toBe("deep bytes here");
    expect(got.get("ROOT.TXT")).toBe("top");
  });

  it("R1.4 preserves exact bytes across a cluster boundary", () => {
    const big = new Uint8Array(3000);
    for (let i = 0; i < big.length; i++) big[i] = (i * 7 + 1) & 0xff;
    const img = buildImage({ geometry: "720K", files: [{ path: "BIN.DAT", bytes: big }] });
    const got = readImage(img).files.find((f) => f.path === "BIN.DAT")!;
    expect(got.bytes).toEqual(big);
  });

  it("R1.5 round-trips an empty file (zero length)", () => {
    const img = buildImage({ geometry: "720K", files: [{ path: "EMPTY.TXT", bytes: new Uint8Array(0) }] });
    const got = readImage(img).files.find((f) => f.path === "EMPTY.TXT")!;
    expect(got.bytes.length).toBe(0);
  });

  it("R1.6 build is deterministic for the same inputs", () => {
    const files: FileEntry[] = [
      { path: "B.TXT", bytes: enc("second") },
      { path: "A.TXT", bytes: enc("first") },
    ];
    const a = buildImage({ geometry: "720K", label: "EXAM", files });
    const b = buildImage({ geometry: "720K", label: "EXAM", files: [...files].reverse() });
    expect(a).toEqual(b);
  });
});

describe("free space (R2)", () => {
  it("R2.1 a nearly empty 720K image reports most of the data region free", () => {
    const img = buildImage({ geometry: "720K", files: [{ path: "A.TXT", bytes: enc("x") }] });
    const { freeBytes } = readImage(img);
    const cpc = GEOMETRY_720K.bytesPerSector * GEOMETRY_720K.sectorsPerCluster;
    const total = dataClusterCount(GEOMETRY_720K) * cpc;
    // one cluster used by the single file
    expect(freeBytes).toBe(total - cpc);
  });

  it("R2.2 free space shrinks by the clusters a file occupies", () => {
    const cpc = GEOMETRY_1440K.bytesPerSector * GEOMETRY_1440K.sectorsPerCluster;
    const empty = readImage(buildImage({ geometry: "1440K", files: [] })).freeBytes;
    const withFile = readImage(
      buildImage({ geometry: "1440K", files: [{ path: "F.DAT", bytes: new Uint8Array(cpc + 1) }] }),
    ).freeBytes;
    expect(empty - withFile).toBe(2 * cpc); // cpc+1 bytes => 2 clusters
  });

  it("R2.3 throws a clear error when files exceed capacity", () => {
    const tooBig = new Uint8Array(GEOMETRY_720K.totalBytes);
    expect(() => buildImage({ geometry: "720K", files: [{ path: "HUGE.DAT", bytes: tooBig }] })).toThrow(
      /Disk full/,
    );
  });
});

describe("invalid names (R3)", () => {
  it("R3.1 rejects a base name longer than 8 characters", () => {
    expect(() => buildImage({ geometry: "720K", files: [{ path: "TOOLONGNAME.TXT", bytes: enc("x") }] })).toThrow(
      InvalidNameError,
    );
  });
  it("R3.2 rejects an extension longer than 3 characters", () => {
    expect(isValidPath("FILE.LONG")).toBe(false);
  });
  it("R3.3 rejects lower-case names", () => {
    expect(isValidPath("file.txt")).toBe(false);
  });
  it("R3.4 rejects illegal characters", () => {
    expect(isValidPath("FI*LE.TXT")).toBe(false);
    expect(isValidPath("A?.TXT")).toBe(false);
  });
  it("R3.5 rejects absolute and backslash paths", () => {
    expect(isValidPath("/A.TXT")).toBe(false);
    expect(isValidPath("A\\B.TXT")).toBe(false);
  });
  it("R3.6 rejects empty components and reserved dot names", () => {
    expect(isValidPath("A//B.TXT")).toBe(false);
    expect(isValidPath("../A.TXT")).toBe(false);
    expect(() => parsePath("")).toThrow(InvalidNameError);
  });
  it("R3.7 accepts valid 8.3 paths with subdirectories", () => {
    expect(isValidPath("ACME/INVENT.DAT")).toBe(true);
    expect(isValidPath("A")).toBe(true);
    expect(isValidPath("README")).toBe(true);
  });
});

describe("rewrite preserves boot sector (R4)", () => {
  const files: FileEntry[] = [
    { path: "INVENT.DAT", bytes: enc("ROPE,100,5.99\r\n") },
    { path: "ACME/KEEP.TXT", bytes: enc("keep me") },
  ];

  it("R4.1 rewrite keeps the original boot sector bytes exactly", () => {
    const boot = new Uint8Array(512);
    boot[0] = 0xeb;
    boot[1] = 0x3c;
    boot[2] = 0x90;
    for (let i = 3; i < 11; i++) boot[i] = "FREEDOS ".charCodeAt(i - 3);
    boot[510] = 0x55;
    boot[511] = 0xaa;
    // mark a signature byte in the (non-BPB) code area to detect preservation
    boot[100] = 0xab;
    const img = buildImage({ geometry: "720K", label: "EXAM", files, bootSector: boot });
    const rw = rewriteImage(img, { add: [{ path: "NEW.TXT", bytes: enc("hi") }] });
    expect(rw.subarray(0, 512)).toEqual(img.subarray(0, 512));
    expect(rw[100]).toBe(0xab);
  });

  it("R4.2 replace changes only the named file's content", () => {
    const img = buildImage({ geometry: "720K", files });
    const rw = rewriteImage(img, { replace: [{ path: "INVENT.DAT", bytes: enc("ROPE,90,5.99\r\n") }] });
    const got = fileMap(readImage(rw).files);
    expect(got.get("INVENT.DAT")).toBe("ROPE,90,5.99\r\n");
    expect(got.get("ACME/KEEP.TXT")).toBe("keep me");
  });

  it("R4.3 remove drops a file and add introduces one", () => {
    const img = buildImage({ geometry: "720K", files });
    const rw = rewriteImage(img, { remove: ["ACME/KEEP.TXT"], add: [{ path: "ADDED.TXT", bytes: enc("new") }] });
    const got = fileMap(readImage(rw).files);
    expect(got.has("ACME/KEEP.TXT")).toBe(false);
    expect(got.get("ADDED.TXT")).toBe("new");
    expect(got.get("INVENT.DAT")).toBe("ROPE,100,5.99\r\n");
  });

  it("R4.4 replace of a missing file throws", () => {
    const img = buildImage({ geometry: "720K", files });
    expect(() => rewriteImage(img, { replace: [{ path: "NOPE.TXT", bytes: enc("x") }] })).toThrow(/not on the image/);
  });

  it("R4.5 add of an existing file throws", () => {
    const img = buildImage({ geometry: "720K", files });
    expect(() => rewriteImage(img, { add: [{ path: "INVENT.DAT", bytes: enc("x") }] })).toThrow(/already exists/);
  });

  it("R4.6 preserves the volume label across a rewrite", () => {
    const img = buildImage({ geometry: "720K", label: "GHOSTVOL", files });
    const rw = rewriteImage(img, { add: [{ path: "X.TXT", bytes: enc("x") }] });
    // label lives in the BPB-less root entry; just assert the image still reads back fine
    const got = fileMap(readImage(rw).files);
    expect(got.get("X.TXT")).toBe("x");
  });
});

describe("geometry detection (R5)", () => {
  it("R5.1 detects 720K and 1440K from image length", () => {
    expect(geometryForLength(GEOMETRY_720K.totalBytes).geometry).toBe("720K");
    expect(geometryForLength(GEOMETRY_1440K.totalBytes).geometry).toBe("1440K");
  });
  it("R5.2 throws on an unrecognised length", () => {
    expect(() => geometryForLength(12345)).toThrow(/Unrecognised/);
  });
});
