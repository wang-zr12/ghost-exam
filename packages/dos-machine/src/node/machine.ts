// The Node v86 wrapper: boot, snapshot, screen read, paced keyboard, combos,
// settle and disk read. Node-only (it loads the v86 build and reads timing
// from Node). Platform code stays here under src/node/ per the structure rules.

import { createRequire } from "node:module";
import { performance } from "node:perf_hooks";

import {
  CHUNK_INTERVAL_MS,
  MAX_CHUNK_SIZE,
  chunkText,
} from "../pacing.js";
import {
  comboScancodes,
  specialKeyScancodes,
  textScancodes,
  type Modifier,
  type SpecialKey,
} from "../keymap.js";
import {
  SCREEN_COLS,
  SCREEN_ROWS,
  decodeAttr,
  frameContainsAll,
  isFullScreenTextUi,
  makeTextFrame,
  type AttrCell,
  type ScreenPattern,
  type TextFrame,
} from "../screen.js";

const require = createRequire(import.meta.url);

/** Read access to CPU memory, used as independent colour/cursor sources. */
interface CpuLike {
  /** Byte read through the CPU's physical read path. */
  read8?(address: number): number;
  /** Byte read through the memory-map dispatcher (VGA aperture included). */
  mmap_read8?(address: number): number;
  /** Installed hardware devices; we use the VGA. */
  devices?: { vga?: VgaLike };
}

/** The slice of the VGA device we read for colours and the hardware cursor. */
interface VgaLike {
  /** Decoded read of VGA memory at a physical address (text char/attr bytes). */
  vga_memory_read?(address: number): number;
  /** Raw interleaved text-mode memory (char, attr, char, attr, ...). */
  vga_memory?: Uint8Array;
  /** Hardware cursor location as a linear cell offset from the display start. */
  cursor_address?: number;
  /** Latched start address (cells) of the visible page. */
  start_address_latched?: number;
  /** Current start address (cells) of the visible page. */
  start_address?: number;
  /** Columns per row (80 in our text mode). */
  max_cols?: number;
}

/** Minimal shape of the v86 class we use, so we need no @types from v86 runtime. */
interface V86Like {
  add_listener(event: string, cb: (arg: unknown) => void): void;
  remove_listener?(event: string, cb: (arg: unknown) => void): void;
  save_state(): Promise<ArrayBuffer>;
  restore_state(state: ArrayBuffer): Promise<void>;
  keyboard_send_text(text: string): void;
  keyboard_send_scancodes(codes: number[], intervalMs?: number): Promise<void> | void;
  read_memory(offset: number, length: number): Uint8Array;
  get_disk_fdb?(): unknown;
  v86?: { cpu?: ({ devices?: { fdc?: { drives?: FdcDrive[] } } } & CpuLike) };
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
  /**
   * Pause between make/break edges for text typed in a full-screen text UI,
   * ms. Default 65. Only used when the screen is detected as a TUI.
   */
  readonly editorTextEdgeMs?: number;
  /**
   * Pause between make/break edges for special keys and modifier combos in a
   * full-screen text UI, ms. Default 130.
   */
  readonly editorKeyEdgeMs?: number;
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

// Editor keyboard pacing (measured). In a full-screen text UI the BIOS
// character path drops case and spaces, so every keystroke is sent as raw
// scancodes with a pause between each make/break edge. Letters and text land
// reliably at ~65 ms per edge; combos and special keys (Alt+letter for a menu,
// Enter) want the slower ~130 ms the menu driver needs.
const EDITOR_TEXT_EDGE_MS = 65;
const EDITOR_KEY_EDGE_MS = 130;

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
  readonly #editorTextEdgeMs: number;
  readonly #editorKeyEdgeMs: number;

  /** Monotonic time (ms) of the last observed screen write. */
  #lastScreenWriteAt = performance.now();

  /** Monotonic time (ms) of the last key/text we sent to the guest. */
  #lastInputAt = 0;

  /**
   * Whether the last settled screen looked like a full-screen text UI. The
   * keyboard uses this to pick the editor-safe scancode path. It is refreshed
   * on every settle/readScreen, so it tracks the live screen, never a task id.
   */
  #editorMode = false;

  private constructor(
    emulator: V86Like,
    chunkIntervalMs: number,
    editorTextEdgeMs: number,
    editorKeyEdgeMs: number,
  ) {
    this.#emulator = emulator;
    this.#chunkIntervalMs = chunkIntervalMs;
    this.#editorTextEdgeMs = editorTextEdgeMs;
    this.#editorKeyEdgeMs = editorKeyEdgeMs;
    // Track screen activity so settle() can wait for a quiet window.
    this.#emulator.add_listener("screen-put-char", () => {
      this.#lastScreenWriteAt = performance.now();
    });
  }

  /** The underlying v86 instance, for advanced callers. */
  get emulator(): V86Like {
    return this.#emulator;
  }

  /** Whether the machine currently judges the screen to be a full-screen text UI. */
  get inEditorMode(): boolean {
    return this.#editorMode;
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
      options.editorTextEdgeMs ?? EDITOR_TEXT_EDGE_MS,
      options.editorKeyEdgeMs ?? EDITOR_KEY_EDGE_MS,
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
   * Read the whole 80x25 screen as a settled frame. Characters come from the
   * emulator's screen adapter (R10.1). The colour layer comes from VGA text
   * memory when a source works headless (R10.4/R10.5); otherwise the Frame is
   * text-only. Also refreshes the editor-mode flag (see {@link inEditorMode}).
   */
  readScreen(): TextFrame {
    const rows = this.#readRowsFromAdapter();
    const attrs = this.#readAttrsFromVga();
    const cursor = this.#readCursor();
    const frame = makeTextFrame(rows, cursor, attrs);
    this.#editorMode = isFullScreenTextUi(frame);
    return frame;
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

  #readRowsFromAdapter(): string[] {
    const adapter = this.#emulator.screen_adapter;
    if (adapter && typeof adapter.get_text_screen === "function") {
      const rows = adapter.get_text_screen();
      if (Array.isArray(rows)) return rows.map((r) => String(r));
    }
    // Last resort: a blank screen, so the frame is still well formed.
    return [];
  }

  /**
   * Read colour attributes straight from VGA text memory.
   *
   * `read_memory(0xB8000, ...)` is unreliable headless (it reads back zero for
   * the attribute plane), so we try the colour sources in the measured probe
   * order and use the first that yields real bytes:
   *   1. `cpu.read8` at the 0xB8000 aperture,
   *   2. `cpu.mmap_read8` at the same aperture,
   *   3. the VGA device's `vga_memory_read`,
   *   4. the VGA device's raw `vga_memory` buffer.
   *
   * Returns null when no source works, so the Frame is text-only (colours
   * absent) per the contract. Colours are never guessed.
   */
  #readAttrsFromVga(): AttrCell[][] | null {
    const read = this.#vgaCellReader();
    if (!read) return null;

    const attrs: AttrCell[][] = [];
    for (let r = 0; r < SCREEN_ROWS; r++) {
      const attrRow: AttrCell[] = [];
      for (let c = 0; c < SCREEN_COLS; c++) {
        const cell = (r * SCREEN_COLS + c) * 2;
        attrRow.push(decodeAttr(read(cell + 1)));
      }
      attrs.push(attrRow);
    }
    return attrs;
  }

  /**
   * Resolve a function that reads one byte of VGA text memory by its offset
   * from 0xB8000, honouring the display start page, using the first working
   * source in the probe order. Returns null when no source is usable.
   */
  #vgaCellReader(): ((offset: number) => number) | null {
    const cpu = this.#emulator.v86?.cpu;
    const vga = cpu?.devices?.vga;
    const base = 0xb8000;

    // The visible page may be scrolled; VGA start address is in cells.
    const startCells = vga
      ? (vga.start_address_latched ?? vga.start_address ?? 0)
      : 0;
    const startBytes = startCells * 2;

    const probe = (read: (addr: number) => number): ((offset: number) => number) | null => {
      try {
        // Sample a couple of cells to confirm the source returns plausible bytes.
        const a = read(base) & 0xff;
        const b = read(base + 1) & 0xff;
        if (a === 0 && b === 0) {
          // Could be a genuinely blank first cell; sample more before rejecting.
          let seen = 0;
          for (let i = 0; i < SCREEN_COLS * 2; i += 2) seen |= read(base + i) & 0xff;
          if (seen === 0) return null;
        }
        return (offset: number) => read(base + startBytes + offset) & 0xff;
      } catch {
        return null;
      }
    };

    if (cpu && typeof cpu.read8 === "function") {
      const r = probe((addr) => cpu.read8!(addr));
      if (r) return r;
    }
    if (cpu && typeof cpu.mmap_read8 === "function") {
      const r = probe((addr) => cpu.mmap_read8!(addr));
      if (r) return r;
    }
    if (vga && typeof vga.vga_memory_read === "function") {
      const r = probe((addr) => vga.vga_memory_read!(addr));
      if (r) return r;
    }
    if (vga && vga.vga_memory instanceof Uint8Array) {
      const mem = vga.vga_memory;
      // vga_memory is indexed from the aperture base, not a physical address.
      const r = probe((addr) => mem[addr - base] ?? 0);
      if (r) return r;
    }
    return null;
  }

  /**
   * Read the cursor row/column. Prefers the VGA hardware cursor
   * (`cursor_address` relative to the display start, with `max_cols` columns),
   * falling back to the BIOS data area (`read_memory(0x450, 2)` → col, row).
   */
  #readCursor(): { row: number; col: number } | null {
    const vga = this.#emulator.v86?.cpu?.devices?.vga;
    if (vga && typeof vga.cursor_address === "number") {
      const cols = vga.max_cols && vga.max_cols > 0 ? vga.max_cols : SCREEN_COLS;
      const start = vga.start_address_latched ?? vga.start_address ?? 0;
      const rel = vga.cursor_address - start;
      if (rel >= 0) {
        const row = Math.floor(rel / cols);
        const col = rel % cols;
        if (row >= 0 && row < SCREEN_ROWS && col >= 0 && col < SCREEN_COLS) {
          return { row, col };
        }
      }
    }
    // Validated BDA fallback.
    try {
      // BIOS data area: 0x450 holds column then row for page 0.
      const bda = this.#emulator.read_memory(0x450, 2);
      const col = bda[0];
      const row = bda[1];
      if (col === undefined || row === undefined) return null;
      if (col >= SCREEN_COLS || row >= SCREEN_ROWS) return null;
      return { row, col };
    } catch {
      return null;
    }
  }

  // --- Keyboard ------------------------------------------------------------

  /**
   * Type printable text. On the plain DOS command line this uses the fast
   * paced BIOS character path (chunks of at most 8 characters sent
   * {@link CHUNK_INTERVAL_MS} apart), which is what DOS and the ACME app read.
   *
   * In a full-screen text UI (detected from the screen's colour attributes),
   * the BIOS character path drops case and spaces, so every character is sent
   * as raw make/break scancodes paced edge by edge instead. Case, spaces and
   * punctuation are preserved either way. Optionally presses Enter at the end.
   */
  async typeText(text: string, options: TypeOptions = {}): Promise<void> {
    if (this.#editorMode) {
      await this.#typeTextAsScancodes(text);
      if (options.enter) await this.pressKey("enter");
      return;
    }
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

  /**
   * Type text in a full-screen text UI as raw scancodes, pacing each make/break
   * edge so the program's keyboard handler never drops a character.
   */
  async #typeTextAsScancodes(text: string): Promise<void> {
    const codes = textScancodes(text);
    await this.#sendPacedScancodes(codes, this.#editorTextEdgeMs);
  }

  /**
   * Press one special key (enter, esc, arrows, F-keys, ...). In editor mode the
   * make/break edges are paced; otherwise they are sent in one burst, which the
   * DOS prompt accepts.
   */
  async pressKey(key: SpecialKey): Promise<void> {
    const codes = specialKeyScancodes(key);
    if (this.#editorMode) {
      await this.#sendPacedScancodes(codes, this.#editorKeyEdgeMs);
      return;
    }
    this.#emulator.keyboard_send_scancodes(codes);
    this.#lastInputAt = performance.now();
  }

  /**
   * Press a modifier+key combo, for example alt+"f" to open a FreeDOS EDIT
   * menu. `key` may be a special key name or a single letter/digit. In editor
   * mode each make/break edge is paced, because a menu driver reads the raw
   * keyboard and misses an all-at-once burst; otherwise it is sent in one call.
   */
  async pressCombo(modifiers: Modifier[], key: string): Promise<void> {
    const codes = comboScancodes(modifiers, key);
    if (this.#editorMode) {
      await this.#sendPacedScancodes(codes, this.#editorKeyEdgeMs);
      return;
    }
    this.#emulator.keyboard_send_scancodes(codes);
    this.#lastInputAt = performance.now();
  }

  /** Send raw scancodes. Escape hatch for keys not in the map. */
  sendScancodes(codes: number[]): void {
    this.#emulator.keyboard_send_scancodes(codes);
    this.#lastInputAt = performance.now();
  }

  /**
   * Send scancodes with a pause between every byte (make or break edge), using
   * v86's built-in per-code interval. Awaits completion so callers settle only
   * after the whole sequence has been delivered.
   */
  async #sendPacedScancodes(codes: number[], edgeMs: number): Promise<void> {
    this.#lastInputAt = performance.now();
    await this.#emulator.keyboard_send_scancodes(codes, edgeMs);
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
