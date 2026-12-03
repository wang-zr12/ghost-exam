// Build the curated Ghost Exam 720K boot floppy from the local FreeDOS image.
//
// Input: third_party/boot/freedos722.img (the FreeDOS "Ripcord" 720K boot
// disk, kept locally; see third_party/boot/SOURCE.md).
// Output: third_party/boot/ghostexam-a.img.
//
// The build is reproducible: it uses the fat12 rewrite API, which preserves the
// original boot sector byte for byte, keeps only the files the exam needs, drops
// the games/demos/test files, and installs our own AUTOEXEC.BAT. Given the same
// input image, it always produces the same output bytes.
//
// This file is a Node build script: it is the one place that reads and writes
// files. The reusable, isomorphic part (curateBootFloppy) does no I/O, so it can
// be unit-tested without the disk.

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { curateBootFloppy } from "./curate-boot-floppy.js";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(here, "../../..");
const inputPath = resolve(repoRoot, "third_party/boot/freedos722.img");
const outputPath = resolve(repoRoot, "third_party/boot/ghostexam-a.img");

function main(): void {
  let source: Uint8Array;
  try {
    source = new Uint8Array(readFileSync(inputPath));
  } catch {
    throw new Error(
      `Cannot read the FreeDOS boot image at ${inputPath}. ` +
        `This build needs the local binary input; it is not published with the repo.`,
    );
  }

  const image = curateBootFloppy(source);
  writeFileSync(outputPath, image);
  // eslint-disable-next-line no-console
  console.log(
    `Wrote curated boot floppy: ${outputPath} (${image.length} bytes).`,
  );
}

main();
