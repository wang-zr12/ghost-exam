// The Node v86 wrapper: boot, snapshot, screen read, paced keyboard, combos,
// settle and disk read. Node-only (it loads the v86 build and reads timing
// from Node). Platform code stays here under src/node/ per the structure rules.

import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";

import {
  CHUNK_INTERVAL_MS,
  MAX_CHUNK_SIZE,
  chunkText,
} from "../pacing.ts";
import {
  comboScancodes,
  specialKeyScancodes,
  type Modifier,
  type SpecialKey,
} from "../keymap.ts";
import {
  SCREEN_COLS,
  SCREEN_ROWS,
  frameContainsAll,
  makeTextFrame,
  type ScreenPattern,
  type TextFrame,
} from "../screen.ts";

const require = createRequire(import.meta.url);

/** Minimal shape of the v86 class we use, so we need no @types from v86 runtime. */
interface V86Like {
  add_listener(event: string, cb: (arg: unknown) => void): void;
  remove_listener?(event: string, cb: (arg: unknown) => void): void;
  save_state(): Promise<ArrayBuffer>;
  restore_state(state: ArrayBuffer): Promise<void>;
  keyboard_send_text(text: string): void;
  keyboard_send_scancodes(codes: number[]): void;
  read_memory(offset: number, length: number): Uint8Array;
  get_disk_fdb?(): unknown;
  v86?: { cpu?: { devices?: { fdc?: { drives?: FdcDrive[] } } } };
  screen_adapter?: { get_text_screen?(): string[] };
  destroy?(): Promise<void> | void;
}

interface FdcDrive {
  buffer?: { buffer?: ArrayBuffer } | null;
  get_buffer?(cb?: (buf: ArrayBuffer) => void): ArrayBuffer | void;
}

/** The hardware assets the machine boots with, as raw bytes. */
export interface MachineAssets {
  /** SeaBIOS image bytes. */
  readonly bios: Uint8Array;
  /** VGA BIOS image bytes. */
  readonly vgaBios: Uint8Array;
  /** Boot floppy (A:) bytes, 720 KB FAT12. */
  readonly bootFloppy: Uint8Array;
  /** Exam floppy (B:) bytes, 1.44 MB FAT12. Optional: some tests boot A: only. */
  readonly examFloppy?: Uint8Array;
}

/** Options that tune boot and timing. Defaults match the measured facts. */
export interface MachineOptions {
  /** Memory size in bytes. Default 32 MiB. */
  readonly memorySize?: number;
  /** VGA memory size in bytes. Default 2 MiB. */
  readonly vgaMemorySize?: number;
  /** How long to wait for the DOS prompt after ready, ms. Default 60000. */
  readonly promptTimeoutMs?: number;
  /** Explicit path to the v86 wasm. Default resolves from the v86 package. */
  readonly wasmPath?: string;
  /** Override the pause between key chunks, ms. Default {@link CHUNK_INTERVAL_MS}. */
  readonly chunkIntervalMs?: number;
}

/** Options for {@link DosMachine.settle}. */
export interface SettleOptions {
  /** Quiet window with no screen writes before we call it settled, ms. Default 300. */
  readonly quietMs?: number;
  /** Hard cap on waiting, ms. Default 5000. */
  readonly capMs?: number;
  /**
   * Grace period after the last input before settle may conclude the screen is
   * quiet, ms. This lets the guest start echoing a keypress before we sample,
   * so a just-sent key is never missed. Default 150.
   */
  readonly graceMs?: number;
}

/** Options for {@link DosMachine.typeText}. */
export interface TypeOptions {
  /** Press Enter after the text. Default false. */
  readonly enter?: boolean;
}

const DEFAULT_MEMORY = 32 * 1024 * 1024;
const DEFAULT_VGA_MEMORY = 2 * 1024 * 1024;
const DEFAULT_PROMPT_TIMEOUT_MS = 60_000;
const DEFAULT_SETTLE_QUIET_MS = 300;
const DEFAULT_SETTLE_CAP_MS = 5_000;
const DEFAULT_SETTLE_GRACE_MS = 150;
const DOS_PROMPT = /[A-Z]:\\>/;
const RESTORE_SETTLE_MS = 250; // steering: wait >= 200 ms after restore.

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  // Slice exactly to the file's bytes, as the loader options require.
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength
    ? (bytes.buffer as ArrayBuffer)
    : (bytes.slice().buffer as ArrayBuffer);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * A booted DOS machine. Construct with {@link DosMachine.boot}, which resolves
 * once DOS is at its prompt. Every method is small and does one thing.
 */
export class DosMachine {
  readonly #emulator: V86Like;
  readonly #chunkIntervalMs: number;

  /** Monotonic time (ms) of the last observed screen write. */
  #lastScreenWriteAt = performance.now();

  /** Monotonic time (ms) of the last key/text we sent to the guest. */
  #lastInputAt = 0;

  private constructor(emulator: V86Like, chunkIntervalMs: number) {
    this.#emulator = emulator;
    this.#chunkIntervalMs = chunkIntervalMs;
    // Track screen activity so settle() can wait for a quiet window.
    this.#emulator.add_listener("screen-put-char", () => {
      this.#lastScreenWriteAt = performance.now();
    });
  }

  /** The underlying v86 instance, for advanced callers. */
  get emulator(): V86Like {
    return this.#emulator;
  }

  /**
   * Boot a machine with the given assets and wait for the DOS prompt.
   * Resolves once the screen shows a drive prompt such as `A:\>` or `B:\>`.
   */
  static async boot(
    assets: MachineAssets,
    options: MachineOptions = {},
  ): Promise<DosMachine> {
    const { V86 } = require("v86") as { V86: new (opts: Record<string, unknown>) => V86Like };
    const wasmPath =
      options.wasmPath ?? require.resolve("v86/build/v86.wasm");

    const config: Record<string, unknown> = {
      wasm_path: wasmPath,
      memory_size: options.memorySize ?? DEFAULT_MEMORY,
      vga_memory_size: options.vgaMemorySize ?? DEFAULT_VGA_MEMORY,
      bios: { buffer: toArrayBuffer(assets.bios) },
      vga_bios: { buffer: toArrayBuffer(assets.vgaBios) },
      fda: { buffer: toArrayBuffer(assets.bootFloppy) },
      autostart: true,
    };
    if (assets.examFloppy) {
      config.fdb = { buffer: toArrayBuffer(assets.examFloppy) };
    }

    const emulator = new V86(config);

    await waitForEvent(emulator, "emulator-ready");

    const machine = new DosMachine(
      emulator,
      options.chunkIntervalMs ?? CHUNK_INTERVAL_MS,
    );

    const ok = await waitForScreen(
      emulator,
      DOS_PROMPT,
      options.promptTimeoutMs ?? DEFAULT_PROMPT_TIMEOUT_MS,
    );
    if (!ok) {
      await machine.destroy();
      throw new Error(
        "DosMachine.boot: timed out waiting for the DOS prompt. Check the boot floppy and BIOS images.",
      );
    }
    return machine;
  }

  // --- Snapshots -----------------------------------------------------------

  /** Save the full machine state. About 4.3 MB; fast. */
  async snapshot(): Promise<ArrayBuffer> {
    return this.#emulator.save_state();
  }

  /**
   * Restore a previously saved state and wait for the machine to be ready for
   * input. Reads nothing from the screen until after the settle delay, as the
   * known quirk requires.
   */
  async restore(state: ArrayBuffer): Promise<void> {
    await this.#emulator.restore_state(state);
    await sleep(RESTORE_SETTLE_MS);
    this.#lastScreenWriteAt = performance.now();
    this.#lastInputAt = 0;
  }

  // --- Screen --------------------------------------------------------------

  /**
   * Read the whole 80x25 screen from the adapter as a settled frame. Prefer
   * {@link settle} first; this method reads immediately.
   */
  readScreen(): TextFrame {
    const rows = this.#readRows();
    const cursor = this.#readCursor();
    return makeTextFrame(rows, cursor);
  }

  /**
   * Wait until no screen write has happened for `quietMs`, capped at `capMs`.
   * Returns the settled frame. "Settled" is the measured definition: no
   * screen-put-char for 300 ms, hard cap 5 s.
   */
  async settle(options: SettleOptions = {}): Promise<TextFrame> {
    const quietMs = options.quietMs ?? DEFAULT_SETTLE_QUIET_MS;
    const capMs = options.capMs ?? DEFAULT_SETTLE_CAP_MS;
    const graceMs = options.graceMs ?? DEFAULT_SETTLE_GRACE_MS;
    const start = performance.now();

    for (;;) {
      const now = performance.now();
      const sinceInput = now - this.#lastInputAt;
      const quietFor = now - this.#lastScreenWriteAt;
      // Only conclude "quiet" once the guest has had `graceMs` to react to the
      // last input, so a just-sent keypress is never sampled before its echo.
      const graceDone = sinceInput >= graceMs;
      if (graceDone && quietFor >= quietMs) break;
      if (now - start >= capMs) break;
      const waits = [50];
      if (!graceDone) waits.push(graceMs - sinceInput);
      if (quietFor < quietMs) waits.push(quietMs - quietFor);
      waits.push(capMs - (now - start));
      const waitMs = Math.max(10, Math.min(...waits));
      await sleep(waitMs);
    }
    return this.readScreen();
  }

  /**
   * Wait until the settled screen contains every pattern, or the timeout
   * passes. Returns the frame when matched, or null on timeout.
   */
  async waitForScreenContains(
    patterns: ScreenPattern | readonly ScreenPattern[],
    options: { timeoutMs?: number } & SettleOptions = {},
  ): Promise<TextFrame | null> {
    const list = Array.isArray(patterns) ? patterns : [patterns as ScreenPattern];
    const timeoutMs = options.timeoutMs ?? DEFAULT_PROMPT_TIMEOUT_MS;
    const start = performance.now();
    for (;;) {
      const frame = await this.settle(options);
      if (frameContainsAll(frame, list)) return frame;
      if (performance.now() - start >= timeoutMs) return null;
      await sleep(50);
    }
  }

  #readRows(): string[] {
    const adapter = this.#emulator.screen_adapter;
    if (adapter && typeof adapter.get_text_screen === "function") {
      const rows = adapter.get_text_screen();
      if (Array.isArray(rows)) return rows.map((r) => String(r));
    }
    // Fallback: build from VGA text memory at 0xB8000 (char byte, attr byte).
    return this.#readRowsFromVga();
  }

  #readRowsFromVga(): string[] {
    const mem = this.#emulator.read_memory(0xb8000, SCREEN_COLS * SCREEN_ROWS * 2);
    const rows: string[] = [];
    for (let r = 0; r < SCREEN_ROWS; r++) {
      let line = "";
      for (let c = 0; c < SCREEN_COLS; c++) {
        const code = mem[(r * SCREEN_COLS + c) * 2] ?? 0;
        line += code === 0 ? " " : String.fromCharCode(code);
      }
      rows.push(line);
    }
    return rows;
  }

  #readCursor(): { row: number; col: number } | null {
    try {
      // BIOS data area: 0x450 holds column then row for page 0.
      const bda = this.#emulator.read_memory(0x450, 2);
      const col = bda[0];
      const row = bda[1];
      if (col === undefined || row === undefined) return null;
      if (col > SCREEN_COLS || row > SCREEN_ROWS) return null;
      return { row, col };
    } catch {
      return null;
    }
  }

  // --- Keyboard ------------------------------------------------------------

  /**
   * Type printable text, paced into chunks of at most 8 characters sent
   * {@link CHUNK_INTERVAL_MS} apart, so the 15-key BIOS buffer never overflows.
   * Optionally presses Enter at the end.
   */
  async typeText(text: string, options: TypeOptions = {}): Promise<void> {
    const chunks = chunkText(text, MAX_CHUNK_SIZE);
    for (let i = 0; i < chunks.length; i++) {
      // Defensive: the chunker guarantees this, but assert the contract here.
      const chunk = chunks[i] as string;
      if (chunk.length > MAX_CHUNK_SIZE) {
        throw new Error(`typeText: chunk exceeds ${MAX_CHUNK_SIZE} chars`);
      }
      this.#emulator.keyboard_send_text(chunk);
      this.#lastInputAt = performance.now();
      if (i < chunks.length - 1) await sleep(this.#chunkIntervalMs);
    }
    if (options.enter) {
      if (chunks.length > 0) await sleep(this.#chunkIntervalMs);
      await this.pressKey("enter");
    }
  }

  /** Press one special key (enter, esc, arrows, F-keys, ...). */
  async pressKey(key: SpecialKey): Promise<void> {
    this.#emulator.keyboard_send_scancodes(specialKeyScancodes(key));
    this.#lastInputAt = performance.now();
  }

  /**
   * Press a modifier+key combo, for example alt+"f" to open a FreeDOS EDIT
   * menu. `key` may be a special key name or a single letter/digit.
   */
  async pressCombo(modifiers: Modifier[], key: string): Promise<void> {
    this.#emulator.keyboard_send_scancodes(comboScancodes(modifiers, key));
    this.#lastInputAt = performance.now();
  }

  /** Send raw scancodes. Escape hatch for keys not in the map. */
  sendScancodes(codes: number[]): void {
    this.#emulator.keyboard_send_scancodes(codes);
    this.#lastInputAt = performance.now();
  }

  // --- Disk ----------------------------------------------------------------

  /**
   * Read the current bytes of the exam floppy (B:). Grading parses these with
   * @ghost-exam/fat12; the screen is never trusted for data. Returns a copy so
   * the caller cannot mutate the emulator's buffer.
   */
  readExamDisk(): Uint8Array {
    return this.#readFloppy(1, "get_disk_fdb");
  }

  /** Read the current bytes of the boot floppy (A:). */
  readBootDisk(): Uint8Array {
    return this.#readFloppy(0, "get_disk_fda");
  }

  #readFloppy(driveIndex: number, getter: "get_disk_fda" | "get_disk_fdb"): Uint8Array {
    // 1) Documented accessor. For a buffer image it may return undefined
    //    (the SyncBuffer form expects a callback), so handle every shape.
    const fn = (this.#emulator as unknown as Record<string, unknown>)[getter];
    if (typeof fn === "function") {
      const result = (fn as () => unknown).call(this.#emulator);
      const normalized = normalizeDiskBytes(result);
      if (normalized) return normalized;
    }
    // 2) Reach into the FDC drive buffer directly.
    const drive = this.#emulator.v86?.cpu?.devices?.fdc?.drives?.[driveIndex];
    if (!drive) {
      throw new Error(
        `readFloppy: no floppy in drive ${driveIndex}. Was the machine booted with that disk?`,
      );
    }
    // 2a) SyncBuffer exposes get_buffer(cb) -> cb(ArrayBuffer).
    if (typeof drive.get_buffer === "function") {
      let captured: Uint8Array | null = null;
      const maybe = drive.get_buffer((buf: ArrayBuffer) => {
        captured = new Uint8Array(buf).slice();
      });
      if (captured) return captured;
      const normalized = normalizeDiskBytes(maybe);
      if (normalized) return normalized;
    }
    // 2b) Direct buffer property.
    const ab = drive.buffer?.buffer;
    if (ab) return new Uint8Array(ab).slice();

    throw new Error(
      `readFloppy: could not read drive ${driveIndex} bytes from the emulator.`,
    );
  }

  // --- Lifecycle -----------------------------------------------------------

  /** Stop the emulator and release resources. Safe to call more than once. */
  async destroy(): Promise<void> {
    try {
      await this.#emulator.destroy?.();
    } catch {
      // Best effort; destruction races are not fatal for tests.
    }
  }
}

/** Normalize whatever a disk getter returned into a copied Uint8Array, or null. */
function normalizeDiskBytes(value: unknown): Uint8Array | null {
  if (value instanceof Uint8Array) return value.slice();
  if (value instanceof ArrayBuffer) return new Uint8Array(value).slice();
  return null;
}

/** Resolve once the named emulator event fires. */
function waitForEvent(emulator: V86Like, event: string): Promise<void> {
  return new Promise((resolve) => {
    const cb = () => {
      emulator.remove_listener?.(event, cb);
      resolve();
    };
    emulator.add_listener(event, cb);
  });
}

/** Poll the adapter until the screen contains the pattern, or time out. */
async function waitForScreen(
  emulator: V86Like,
  pattern: RegExp,
  timeoutMs: number,
): Promise<boolean> {
  const start = performance.now();
  for (;;) {
    const adapter = emulator.screen_adapter;
    const rows =
      adapter && typeof adapter.get_text_screen === "function"
        ? adapter.get_text_screen()
        : [];
    if (Array.isArray(rows) && pattern.test(rows.join("\n"))) return true;
    if (performance.now() - start >= timeoutMs) return false;
    await sleep(50);
  }
}
