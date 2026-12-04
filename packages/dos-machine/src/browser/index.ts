// The browser v86 loader: boot, restore, snapshot, read the screen, paced
// keyboard, settle, and read the exam floppy. Browser-only, isomorphic helpers
// aside: no Node built-in is imported anywhere under src/browser/**.
//
// This wraps exactly the verified v86 handles for this build:
//   - the frame: host.screen_adapter.get_text_screen()
//   - the B: floppy: host.v86.cpu.devices.fdc.drives[1].get_buffer()
// The returned floppy buffer is always copied before use (R9.1). Input pacing
// (chunkText / MAX_CHUNK_SIZE / CHUNK_INTERVAL_MS) and the keymap are imported
// from the shared dos-machine helpers, never reimplemented (R1.2, R5).

import {
  CHUNK_INTERVAL_MS,
  MAX_CHUNK_SIZE,
  chunkText,
} from "../pacing.js";
import {
  comboScancodes,
  isModifier,
  isSpecialKey,
  specialKeyScancodes,
  textScancodes,
  type Modifier,
} from "../keymap.js";
import {
  SCREEN_COLS,
  SCREEN_ROWS,
  decodeAttr,
  makeTextFrame,
  isFullScreenTextUi,
  type AttrCell,
  type TextFrame,
} from "../screen.js";

/** URLs for the machine assets. The caller supplies absolute/relative URLs. */
export interface BrowserMachineUrls {
  /** The v86 ES module (`libv86.mjs`). */
  readonly libv86: string;
  /** The v86 WebAssembly binary (`v86.wasm`). */
  readonly wasm: string;
  /** SeaBIOS image. */
  readonly bios: string;
  /** VGA BIOS image. */
  readonly vgaBios: string;
  /** Boot floppy (A:) for the boot fallback. */
  readonly bootFloppy: string;
  /** Exam floppy (B:). */
  readonly examDisk?: string;
}

/** Options that tune boot and timing. Defaults match the measured facts. */
export interface BrowserMachineOptions {
  readonly memorySize?: number;
  readonly vgaMemorySize?: number;
  /** Override the pause between key chunks, ms. Default CHUNK_INTERVAL_MS. */
  readonly chunkIntervalMs?: number;
  /**
   * Override how the v86 module is obtained. Defaults to a dynamic import of
   * `urls.libv86`. Injected only by tests, so a fake instance can prove the
   * keyboard-DOM detach and the programmatic input path without a real
   * emulator or a DOM.
   */
  readonly loadV86Module?: () => Promise<V86Module>;
}

/** Options for {@link BrowserMachine.settle}. */
export interface SettleOptions {
  /** Quiet window with no screen writes before settled, ms. Default 300. */
  readonly quietMs?: number;
  /** Hard cap on waiting, ms. Default 5000. */
  readonly capMs?: number;
}

/** The handle the site consumes. Every machine I/O goes through it. */
export interface BrowserMachine {
  /** Boot from firmware + boot floppy (+ optional exam floppy). */
  boot(): Promise<void>;
  /** Restore a previously saved state and wait >= 200 ms before input. */
  restore(state: ArrayBuffer): Promise<void>;
  /** Save the full machine state. */
  snapshot(): Promise<ArrayBuffer>;
  /** Read the current 80x25 frame from the screen adapter. */
  screen(): TextFrame;
  /** Type printable text, paced in chunks of <= 8 chars, 120 ms apart. */
  type(text: string): Promise<void>;
  /** Press one named key (special key or alt+/ctrl+ letter). */
  press(keyName: string): Promise<void>;
  /** Resolve when the screen is quiet for `quietMs` (hard cap `capMs`). */
  settle(options?: SettleOptions): Promise<TextFrame>;
  /** Read a COPY of the exam floppy (B:) bytes. */
  readExamDisk(): Uint8Array;
  /** Stop the emulator and release resources. */
  dispose(): Promise<void>;
}

/** The v86 class constructor loaded dynamically from libv86.mjs. */
export interface V86Module {
  V86: new (opts: Record<string, unknown>) => V86Instance;
}

interface FdcDrive {
  buffer?: { buffer?: ArrayBuffer } | null;
  get_buffer?(cb?: (buf: ArrayBuffer) => void): ArrayBuffer | void;
}

interface KeyboardAdapter {
  /**
   * v86's keyboard adapter: when created in a DOM it registers `keydown` /
   * `keyup` / `keypress` listeners on `window`. `destroy()` unregisters exactly
   * those DOM listeners while leaving the adapter object and its bus intact, so
   * `keyboard_send_text` / `keyboard_send_scancodes` keep working.
   */
  destroy?(): void;
}

export interface V86Instance {
  add_listener(event: string, cb: (arg: unknown) => void): void;
  remove_listener?(event: string, cb: (arg: unknown) => void): void;
  save_state(): Promise<ArrayBuffer>;
  restore_state(state: ArrayBuffer): Promise<void>;
  keyboard_send_text(text: string): void;
  keyboard_send_scancodes(codes: number[], intervalMs?: number): Promise<void> | void;
  read_memory?(offset: number, length: number): Uint8Array;
  keyboard_adapter?: KeyboardAdapter | null;
  v86?: { cpu?: {
    read8?(address: number): number;
    devices?: {
      fdc?: { drives?: FdcDrive[] };
      vga?: { start_address_latched?: number; start_address?: number };
    };
  } };
  screen_adapter?: { get_text_screen?(): string[] };
  destroy?(): Promise<void> | void;
}

const DEFAULT_MEMORY = 32 * 1024 * 1024;
const DEFAULT_VGA_MEMORY = 2 * 1024 * 1024;
const DEFAULT_SETTLE_QUIET_MS = 300;
const DEFAULT_SETTLE_CAP_MS = 5_000;
// Match the ranked guest keyboard timing for raw-key programs such as FreeDOS EDIT.
const EDITOR_TEXT_EDGE_MS = 65;
const EDITOR_KEY_EDGE_MS = 130;
const RESTORE_WAIT_MS = 250; // steering: wait >= 200 ms after restore.

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchArrayBuffer(url: string): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch machine asset: ${url} (HTTP ${res.status})`);
  }
  return res.arrayBuffer();
}

/**
 * Create a browser DOS machine. The emulator module and every asset are loaded
 * by URL supplied by the caller (the site passes `BASE_URL + "machine/..."`);
 * the loader itself never hard-codes a path.
 */
export function createBrowserMachine(
  urls: BrowserMachineUrls,
  options: BrowserMachineOptions = {},
): BrowserMachine {
  let emulator: V86Instance | null = null;
  let lastScreenWriteAt = 0;
  let editorMode = false;
  const chunkIntervalMs = options.chunkIntervalMs ?? CHUNK_INTERVAL_MS;

  function now(): number {
    return typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  async function loadV86(): Promise<V86Module> {
    if (options.loadV86Module) return options.loadV86Module();
    // Dynamic import keeps the ~1 MB emulator out of the main bundle; the URL is
    // a runtime value, so the bundler leaves it alone.
    return (await import(/* @vite-ignore */ urls.libv86)) as unknown as V86Module;
  }

  function trackScreen(instance: V86Instance): void {
    lastScreenWriteAt = now();
    instance.add_listener("screen-put-char", () => {
      lastScreenWriteAt = now();
    });
  }

  /**
   * Detach v86's keyboard DOM listeners (R5, production fix). On this pinned
   * build the keyboard adapter registers `keydown`/`keyup`/`keypress` on
   * `window` at construction. In the browser those native listeners turn a real
   * key press into v86 scancodes DIRECTLY, on top of our React capture that
   * sends the same text through `keyboard_send_text` — so DOS sees each burst
   * twice (e.g. "INVENTINVENT"). We call `keyboard_adapter.destroy()` to remove
   * just those DOM listeners, which keeps the adapter object and its bus so
   * `keyboard_send_text` / `keyboard_send_scancodes` remain the only input path.
   * We must NOT use `disable_keyboard` / `keyboard_set_enabled(false)`: those
   * also stop programmatic printable text.
   */
  function detachKeyboardDom(instance: V86Instance): void {
    try {
      instance.keyboard_adapter?.destroy?.();
    } catch {
      // Best effort: if this build has no adapter DOM listeners there is
      // nothing to detach, and programmatic input still works.
    }
  }

  function require(): V86Instance {
    if (!emulator) {
      throw new Error("BrowserMachine: not started. Call boot() or restore() first.");
    }
    return emulator;
  }

  async function construct(withExamDisk: boolean): Promise<V86Instance> {
    const { V86 } = await loadV86();
    const [bios, vgaBios, bootFloppy, examDisk] = await Promise.all([
      fetchArrayBuffer(urls.bios),
      fetchArrayBuffer(urls.vgaBios),
      fetchArrayBuffer(urls.bootFloppy),
      withExamDisk && urls.examDisk ? fetchArrayBuffer(urls.examDisk) : Promise.resolve(null),
    ]);
    const config: Record<string, unknown> = {
      wasm_path: urls.wasm,
      memory_size: options.memorySize ?? DEFAULT_MEMORY,
      vga_memory_size: options.vgaMemorySize ?? DEFAULT_VGA_MEMORY,
      bios: { buffer: bios },
      vga_bios: { buffer: vgaBios },
      fda: { buffer: bootFloppy },
      autostart: true,
    };
    if (examDisk) config.fdb = { buffer: examDisk };
    const instance = new V86(config) as V86Instance;
    await waitForEvent(instance, "emulator-ready");
    detachKeyboardDom(instance);
    trackScreen(instance);
    return instance;
  }

  function readRows(instance: V86Instance): string[] {
    const adapter = instance.screen_adapter;
    if (adapter && typeof adapter.get_text_screen === "function") {
      const rows = adapter.get_text_screen();
      if (Array.isArray(rows)) return rows.map((r) => String(r));
    }
    return [];
  }

  function readAttrs(instance: V86Instance, mapped = false): AttrCell[][] | null {
    try {
      const size = SCREEN_ROWS * SCREEN_COLS * 2;
      let bytes: Uint8Array | undefined;
      if (mapped) {
        // v86's bulk RAM reader can return zeroes for the memory-mapped VGA window.
        const cpu = instance.v86?.cpu;
        if (!cpu?.read8) return null;
        const vga = cpu.devices?.vga;
        const start = 0xb8000 + 2 * (vga?.start_address_latched ?? vga?.start_address ?? 0);
        bytes = new Uint8Array(size);
        for (let i = 0; i < size; i++) bytes[i] = cpu.read8(start + i);
      } else {
        bytes = instance.read_memory?.(0xb8000, size);
      }
      if (!bytes) return null;
      let seen = 0;
      for (const b of bytes) seen |= b;
      if (seen === 0) return null;
      const attrs: AttrCell[][] = [];
      for (let r = 0; r < SCREEN_ROWS; r++) {
        const row: AttrCell[] = [];
        for (let c = 0; c < SCREEN_COLS; c++) {
          const cell = (r * SCREEN_COLS + c) * 2;
          row.push(decodeAttr(bytes[cell + 1] ?? 0));
        }
        attrs.push(row);
      }
      return attrs;
    } catch {
      return null;
    }
  }

  function readCursor(instance: V86Instance): { row: number; col: number } | null {
    const read = instance.read_memory;
    if (typeof read !== "function") return null;
    try {
      const bda = read.call(instance, 0x450, 2);
      const col = bda[0];
      const row = bda[1];
      if (col === undefined || row === undefined) return null;
      if (col >= SCREEN_COLS || row >= SCREEN_ROWS) return null;
      return { row, col };
    } catch {
      return null;
    }
  }

  function screen(): TextFrame {
    const instance = require();
    const attrs = readAttrs(instance);
    const frame = makeTextFrame(readRows(instance), readCursor(instance), attrs);
    // Use the same hardware test as the ranked machine. The fallback colour
    // plane is only needed for input routing; keep the compact trace encoding.
    const keyboardAttrs = attrs ?? readAttrs(instance, true);
    editorMode = keyboardAttrs !== null && isFullScreenTextUi({ ...frame, attrs: keyboardAttrs });
    return frame;
  }

  async function settle(settleOptions: SettleOptions = {}): Promise<TextFrame> {
    const quietMs = settleOptions.quietMs ?? DEFAULT_SETTLE_QUIET_MS;
    const capMs = settleOptions.capMs ?? DEFAULT_SETTLE_CAP_MS;
    const start = now();
    for (;;) {
      const t = now();
      if (t - lastScreenWriteAt >= quietMs) break;
      if (t - start >= capMs) break;
      await sleep(Math.max(10, Math.min(50, quietMs - (t - lastScreenWriteAt))));
    }
    return screen();
  }

  async function type(text: string): Promise<void> {
    const instance = require();
    if (editorMode) {
      if (/[^ -~]/u.test(text)) {
        throw new RangeError("Use printable US keyboard characters in this DOS editor. Press Enter separately for a new line.");
      }
      await instance.keyboard_send_scancodes(textScancodes(text), EDITOR_TEXT_EDGE_MS);
      lastScreenWriteAt = now();
      return;
    }
    const chunks = chunkText(text, MAX_CHUNK_SIZE);
    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i] as string;
      if (chunk.length > MAX_CHUNK_SIZE) {
        throw new Error(`type: chunk exceeds ${MAX_CHUNK_SIZE} chars`);
      }
      instance.keyboard_send_text(chunk);
      lastScreenWriteAt = now();
      if (i < chunks.length - 1) await sleep(chunkIntervalMs);
    }
  }

  async function press(keyName: string): Promise<void> {
    const instance = require();
    const codes = scancodesForKeyName(keyName);
    await instance.keyboard_send_scancodes(codes, editorMode ? EDITOR_KEY_EDGE_MS : undefined);
    lastScreenWriteAt = now();
  }

  return {
    async boot(): Promise<void> {
      emulator = await construct(true);
    },
    async restore(state: ArrayBuffer): Promise<void> {
      // A restore needs a running machine; boot the boot floppy first if none.
      if (!emulator) emulator = await construct(false);
      await emulator.restore_state(state);
      await sleep(RESTORE_WAIT_MS);
      lastScreenWriteAt = now();
    },
    async snapshot(): Promise<ArrayBuffer> {
      return require().save_state();
    },
    screen,
    type,
    press,
    settle,
    readExamDisk(): Uint8Array {
      const instance = require();
      const drive = instance.v86?.cpu?.devices?.fdc?.drives?.[1];
      if (!drive) {
        throw new Error(
          "readExamDisk: no floppy in drive B:. Was the machine booted/restored with the exam disk?",
        );
      }
      if (typeof drive.get_buffer === "function") {
        let captured: Uint8Array | null = null;
        const maybe = drive.get_buffer((buf: ArrayBuffer) => {
          captured = new Uint8Array(buf).slice();
        });
        if (captured) return captured;
        if (maybe instanceof ArrayBuffer) return new Uint8Array(maybe).slice();
      }
      const ab = drive.buffer?.buffer;
      if (ab) return new Uint8Array(ab).slice();
      throw new Error("readExamDisk: could not read drive B: bytes from the emulator.");
    },
    async dispose(): Promise<void> {
      try {
        await emulator?.destroy?.();
      } catch {
        // Best effort.
      }
      emulator = null;
    },
  };
}

/**
 * Resolve a contracts KeyName to its make/break scancode sequence using the
 * shared keymap. Handles special keys, and `alt+<letter>` / `ctrl+<letter>`
 * combos (modifier make, key make, key break, modifier break).
 */
export function scancodesForKeyName(keyName: string): number[] {
  if (isSpecialKey(keyName)) return specialKeyScancodes(keyName);
  const plus = keyName.indexOf("+");
  if (plus > 0) {
    const mod = keyName.slice(0, plus);
    const key = keyName.slice(plus + 1);
    if (isModifier(mod)) return comboScancodes([mod as Modifier], key);
  }
  throw new Error(
    `scancodesForKeyName: unknown key '${keyName}'. Use a special key or alt+<letter>/ctrl+<letter>.`,
  );
}

/** Resolve once the named emulator event fires. */
function waitForEvent(instance: V86Instance, event: string): Promise<void> {
  return new Promise((resolve) => {
    const cb = (): void => {
      instance.remove_listener?.(event, cb);
      resolve();
    };
    instance.add_listener(event, cb);
  });
}
