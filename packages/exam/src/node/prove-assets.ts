// Node loader for the Prove_Runner's machine assets.
//
// The Prove_Runner boots the *canonical curated* A: boot floppy
// (third_party/boot/ghostexam-a-2040.img), not the raw upstream FreeDOS image.
// This is the same committed, source-paired image the MCP runtime boots, so a
// fresh clone proves without any uncurated development input. The
// curated AUTOEXEC sets the frozen clock, switches to B: and clears the screen,
// so every attempt starts at the B:\\> prompt against the seed exam disk. The
// exam floppy (B:) bytes are supplied by the caller.
//
// This is the only place the exam package reads the boot floppy and the BIOS
// pair from third_party/. It is Node-only platform code under src/node/. The
// assets shape is declared locally (not imported from dos-machine) so this
// package's typecheck stays independent of the dos-machine source build config.

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

/** The machine assets the emulator boots with (structural, local). */
export interface MachineAssetsLike {
  bios: Uint8Array;
  vgaBios: Uint8Array;
  bootFloppy: Uint8Array;
  examFloppy?: Uint8Array;
}

/** The curated boot floppy and the BIOS pair, relative to the repo root. */
const PATHS = {
  bios: "third_party/bios/seabios.bin",
  vgaBios: "third_party/bios/vgabios.bin",
  /** The curated Ghost Exam boot disk (NOT the raw freedos722.img). */
  bootFloppy: "third_party/boot/ghostexam-a-2040.img",
} as const;

/**
 * Read the BIOS pair and the curated A: boot floppy from third_party/. The exam
 * floppy (B:) is attached later by the Prove_Runner, which hands v86 a fresh
 * slice so the emulator never mutates the grader's baseline bytes.
 */
export async function loadProveAssets(root: string): Promise<MachineAssetsLike> {
  const [bios, vgaBios, bootFloppy] = await Promise.all([
    readBytes(resolve(root, PATHS.bios)),
    readBytes(resolve(root, PATHS.vgaBios)),
    readBytes(resolve(root, PATHS.bootFloppy)),
  ]);
  return { bios, vgaBios, bootFloppy };
}

async function readBytes(path: string): Promise<Uint8Array> {
  try {
    const buf = await readFile(path);
    return new Uint8Array(buf);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`loadProveAssets: could not read '${path}'. ${reason}`);
  }
}
