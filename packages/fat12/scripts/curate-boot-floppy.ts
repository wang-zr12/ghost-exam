// Curate the FreeDOS 720K boot floppy for Ghost Exam, as a pure function.
//
// Given the bytes of the FreeDOS "Ripcord" 720K boot image, produce the bytes
// of the curated Ghost Exam boot floppy. Pure and isomorphic: no Node built-ins,
// no I/O. The Node build script (build-boot-floppy.ts) reads and writes the
// files; this function only transforms bytes, so it is deterministic and
// unit-testable.

import { readImage, rewriteImage } from "../src/index.js";

/**
 * Files we keep on the curated disk. Everything else on the source image is
 * dropped. KERNEL.SYS and COMMAND.COM boot DOS; CONFIG.SYS is the loader config
 * (it loads HIMEM); the FDOS tools and VIM are the period editors/utilities the
 * exam relies on. AUTOEXEC.BAT is kept but its contents are replaced below.
 */
const KEEP: ReadonlySet<string> = new Set([
  "KERNEL.SYS",
  "COMMAND.COM",
  "CONFIG.SYS",
  "AUTOEXEC.BAT",
  "FDOS/HIMEM.EXE",
  "FDOS/EDIT.EXE",
  "FDOS/XCOPY.EXE",
  "FDOS/ATTRIB.COM",
  "VIM.EXE",
]);

/**
 * The Ghost Exam AUTOEXEC.BAT. CRLF line endings (DOS-side text), no banner.
 * Sets the PATH, pins the clock to the fiction's date and time, switches to the
 * exam floppy (B:) and clears the screen.
 */
export const AUTOEXEC_LINES: readonly string[] = [
  "@ECHO OFF",
  "PATH=A:\\;A:\\FDOS",
  "DATE 10-31-1991",
  "TIME 23:47:00",
  "B:",
  "CLS",
];

/** Encode text as CRLF-terminated lines (every line, including the last). */
export function toCrlf(lines: readonly string[]): Uint8Array {
  const text = lines.map((l) => `${l}\r\n`).join("");
  return new TextEncoder().encode(text);
}

/**
 * Transform the FreeDOS boot image into the curated Ghost Exam boot floppy.
 * Preserves the original boot sector (via rewriteImage), keeps only the KEEP
 * set, and installs our AUTOEXEC.BAT.
 */
export function curateBootFloppy(source: Uint8Array): Uint8Array {
  const { files } = readImage(source);
  const present = new Set(files.map((f) => f.path));

  // Fail loudly if the source is missing something we must keep: a silently
  // incomplete boot disk would be worse than a clear error.
  const missing = [...KEEP]
    .filter((p) => p !== "AUTOEXEC.BAT") // AUTOEXEC is replaced, not required
    .filter((p) => !present.has(p));
  if (missing.length > 0) {
    throw new Error(
      `The source boot image is missing required files: ${missing.join(", ")}. ` +
        `Is third_party/boot/freedos722.img the FreeDOS Ripcord 720K disk?`,
    );
  }

  const remove = files.map((f) => f.path).filter((p) => !KEEP.has(p));

  return rewriteImage(source, {
    remove,
    replace: [{ path: "AUTOEXEC.BAT", bytes: toCrlf(AUTOEXEC_LINES) }],
  });
}
