// Tests for the curated Ghost Exam boot floppy builder (WP2b).
//
// These exercise the pure curation function against the real local FreeDOS
// image when it is present. They assert the properties the work package names:
// the boot sector is preserved, the exam tools remain, games/demos/test files
// are gone, the AUTOEXEC is our CRLF script, and the build is reproducible.

import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { readImage } from "../src/index.js";
import { geometryForLength } from "../src/geometry.js";
import {
  AUTOEXEC_LINES,
  curateBootFloppy,
  toCrlf,
} from "../scripts/curate-boot-floppy.js";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const sourcePath = resolve(repoRoot, "third_party/boot/freedos722.img");
const hasSource = existsSync(sourcePath);

function loadSource(): Uint8Array {
  return new Uint8Array(readFileSync(sourcePath));
}

const KEEP = [
  "KERNEL.SYS",
  "COMMAND.COM",
  "CONFIG.SYS",
  "AUTOEXEC.BAT",
  "FDOS/HIMEM.EXE",
  "FDOS/EDIT.EXE",
  "FDOS/XCOPY.EXE",
  "FDOS/ATTRIB.COM",
  "VIM.EXE",
];

describe("toCrlf (AUTOEXEC encoding)", () => {
  it("R-AUTOEXEC terminates every line with CRLF and never emits a bare LF", () => {
    const bytes = toCrlf(["@ECHO OFF", "B:"]);
    const text = new TextDecoder().decode(bytes);
    expect(text).toBe("@ECHO OFF\r\nB:\r\n");
    // No LF that is not preceded by CR.
    for (let i = 0; i < bytes.length; i++) {
      if (bytes[i] === 0x0a) expect(bytes[i - 1]).toBe(0x0d);
    }
  });

  it("R-AUTOEXEC carries exactly the required commands in order", () => {
    expect(AUTOEXEC_LINES).toEqual([
      "@ECHO OFF",
      "PATH=A:\\;A:\\FDOS",
      "DATE 10-31-1991",
      "TIME 23:47:00",
      "B:",
      "CLS",
    ]);
  });
});

describe.skipIf(!hasSource)("curateBootFloppy against the local FreeDOS image", () => {
  it("R-GEOMETRY stays a 720K image", () => {
    const image = curateBootFloppy(loadSource());
    expect(image.length).toBe(737280);
    expect(geometryForLength(image.length).geometry).toBe("720K");
  });

  it("R-BOOTSECTOR preserves the FreeDOS boot sector byte for byte", () => {
    const source = loadSource();
    const image = curateBootFloppy(source);
    expect(Buffer.from(image.subarray(0, 512))).toEqual(
      Buffer.from(source.subarray(0, 512)),
    );
  });

  it("R-KEEP retains exactly the exam files and nothing else", () => {
    const image = curateBootFloppy(loadSource());
    const paths = readImage(image).files.map((f) => f.path).sort();
    expect(paths).toEqual([...KEEP].sort());
  });

  it("R-DROP removes all games, demos and test files", () => {
    const image = curateBootFloppy(loadSource());
    const paths = new Set(readImage(image).files.map((f) => f.path));
    for (const p of paths) {
      expect(p.startsWith("GAMES/")).toBe(false);
      expect(p.startsWith("DEMOS/")).toBe(false);
    }
    for (const gone of ["DEBUG.COM", "NASM.EXE", "README", "HELLO.COM", "FOO"]) {
      expect(paths.has(gone)).toBe(false);
    }
  });

  it("R-KEPT-CONTENT keeps kept files byte-identical to the source", () => {
    const source = loadSource();
    const before = new Map(readImage(source).files.map((f) => [f.path, f.bytes]));
    const after = new Map(
      readImage(curateBootFloppy(source)).files.map((f) => [f.path, f.bytes]),
    );
    for (const p of KEEP) {
      if (p === "AUTOEXEC.BAT") continue; // replaced
      expect(Buffer.from(after.get(p)!), p).toEqual(Buffer.from(before.get(p)!));
    }
  });

  it("R-AUTOEXEC installs our CRLF AUTOEXEC.BAT on the disk", () => {
    const image = curateBootFloppy(loadSource());
    const auto = readImage(image).files.find((f) => f.path === "AUTOEXEC.BAT");
    expect(auto).toBeDefined();
    const text = new TextDecoder().decode(auto!.bytes);
    expect(text).toBe(
      "@ECHO OFF\r\nPATH=A:\\;A:\\FDOS\r\nDATE 10-31-1991\r\nTIME 23:47:00\r\nB:\r\nCLS\r\n",
    );
    expect(text).not.toContain("Welcome to FreeDOS");
  });

  it("R-REPRODUCIBLE produces identical bytes on repeated builds", () => {
    const source = loadSource();
    const a = curateBootFloppy(source);
    const b = curateBootFloppy(source);
    expect(Buffer.from(a)).toEqual(Buffer.from(b));
  });

  it("R-FS reads back as a valid FAT12 filesystem with free space", () => {
    const { files, freeBytes } = readImage(curateBootFloppy(loadSource()));
    expect(files.length).toBe(KEEP.length);
    expect(freeBytes).toBeGreaterThan(0);
  });
});
