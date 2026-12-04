// Node loader for the real hardware assets under third_party/.
//
// WP2 boots the curated Ghost Exam boot disk (A:) and the BIOS pair. The curated
// image is committed and source-paired, so a fresh clone boots without any
// private, uncurated input present. The exam floppy (B:) is supplied by the
// caller as bytes, so this package does not depend on @ghost-exam/fat12 or any
// disk builder.

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import type { MachineAssets } from "./machine.ts";

/** Where to find the third_party assets, and an optional exam floppy. */
export interface LoadAssetsOptions {
  /**
   * Repo root that contains `third_party/`. Defaults to walking up from this
   * module to the repository root.
   */
  readonly repoRoot?: string;
  /** Exam floppy (B:) bytes. When omitted the machine boots A: only. */
  readonly examFloppy?: Uint8Array;
}

const DEFAULT_PATHS = {
  bios: "third_party/bios/seabios.bin",
  vgaBios: "third_party/bios/vgabios.bin",
  // The curated, source-paired A: image proven to reach `B:\>` with the exam
  // clock. It is committed, so a fresh clone boots without the uncurated
  // development input. Override via `bootFloppy` for a custom image.
  bootFloppy: "third_party/boot/ghostexam-a-2040.img",
} as const;

/** Walk up from this file to the repo root (the dir with a package.json workspace). */
function defaultRepoRoot(): string {
  // src/node/assets.ts -> packages/dos-machine -> packages -> repo root.
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, "..", "..", "..", "..");
}

/**
 * Read the BIOS pair and the curated boot floppy from third_party/. Returns a
 * {@link MachineAssets} ready to pass to {@link DosMachine.boot}. Callers that
 * need a different A: image override `bootFloppy` on the returned assets before
 * booting.
 */
export async function loadAssets(options: LoadAssetsOptions = {}): Promise<MachineAssets> {
  const root = options.repoRoot ?? defaultRepoRoot();
  const [bios, vgaBios, bootFloppy] = await Promise.all([
    readBytes(resolve(root, DEFAULT_PATHS.bios)),
    readBytes(resolve(root, DEFAULT_PATHS.vgaBios)),
    readBytes(resolve(root, DEFAULT_PATHS.bootFloppy)),
  ]);
  const assets: MachineAssets = options.examFloppy
    ? { bios, vgaBios, bootFloppy, examFloppy: options.examFloppy }
    : { bios, vgaBios, bootFloppy };
  return assets;
}

async function readBytes(path: string): Promise<Uint8Array> {
  try {
    const buf = await readFile(path);
    return new Uint8Array(buf);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new Error(`loadAssets: could not read '${path}'. ${reason}`);
  }
}
