import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { textScancodes } from "../src/keymap.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createBrowserMachine,
  scancodesForKeyName,
  type BrowserMachineUrls,
  type V86Instance,
  type V86Module,
} from "../src/browser/index.js";

// R5.2 / R5.3 / R6.3: the browser loader resolves named keys through the shared
// keymap. A combo is modifier make, key make, key break, modifier break, so
// `alt+f` is 38 21 A1 B8. Special keys emit make then break.

describe("scancodesForKeyName (R5.2, R5.3, R6.3)", () => {
  it("produces 38 21 A1 B8 for alt+f (R6.3)", () => {
    expect(scancodesForKeyName("alt+f")).toEqual([0x38, 0x21, 0xa1, 0xb8]);
  });

  it("produces make then break for enter (R5.3)", () => {
    expect(scancodesForKeyName("enter")).toEqual([0x1c, 0x9c]);
  });

  it("prefixes extended keys with 0xE0 on make and break (R5.3)", () => {
    expect(scancodesForKeyName("up")).toEqual([0xe0, 0x48, 0xe0, 0xc8]);
  });

  it("resolves ctrl+c as a modifier combo (R6.3)", () => {
    expect(scancodesForKeyName("ctrl+c")).toEqual([0x1d, 0x2e, 0xae, 0x9d]);
  });

  it("rejects an unknown key with an actionable message", () => {
    expect(() => scancodesForKeyName("meta+x")).toThrow(/unknown key/);
  });
});

// R5 (production fix): on a real browser v86 the keyboard adapter registers
// window DOM listeners that turn each physical key into scancodes on top of our
// React capture, so DOS receives every burst twice (e.g. "INVENTINVENT"). The
// loader detaches exactly those DOM listeners via `keyboard_adapter.destroy()`
// after "emulator-ready", and must keep the programmatic text path working.
describe("keyboard DOM detach on boot (R5)", () => {
  const urls: BrowserMachineUrls = {
    libv86: "about:blank",
    wasm: "wasm",
    bios: "bios",
    vgaBios: "vgabios",
    bootFloppy: "boot",
    examDisk: "exam",
  };

  interface FakeInstance extends V86Instance {
    readyListeners: Array<(arg: unknown) => void>;
    adapterDestroyed: boolean;
    disableKeyboardCalled: boolean;
    setEnabledArg: boolean | null;
    sentText: string[];
  }

  function makeFakeModule(): { module: V86Module; instances: FakeInstance[] } {
    const instances: FakeInstance[] = [];
    const module: V86Module = {
      V86: class {
        constructor() {
          const self = this as unknown as FakeInstance;
          self.readyListeners = [];
          self.adapterDestroyed = false;
          self.disableKeyboardCalled = false;
          self.setEnabledArg = null;
          self.sentText = [];
          self.add_listener = (event, cb) => {
            if (event === "emulator-ready") {
              self.readyListeners.push(cb);
              // Fire asynchronously so waitForEvent subscribes first.
              setTimeout(() => cb(undefined), 0);
            }
          };
          self.remove_listener = () => {};
          self.keyboard_adapter = {
            destroy: () => {
              self.adapterDestroyed = true;
            },
          };
          self.keyboard_send_text = (text: string) => {
            self.sentText.push(text);
          };
          self.keyboard_send_scancodes = () => {};
          // These must never be called: they would also kill programmatic text.
          (self as unknown as { disable_keyboard: () => void }).disable_keyboard = () => {
            self.disableKeyboardCalled = true;
          };
          (self as unknown as { keyboard_set_enabled: (v: boolean) => void }).keyboard_set_enabled = (
            v: boolean,
          ) => {
            self.setEnabledArg = v;
          };
          self.screen_adapter = { get_text_screen: () => [] };
          instances.push(self);
        }
      } as unknown as V86Module["V86"],
    };
    return { module, instances };
  }

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("destroys the keyboard adapter DOM listeners after emulator-ready (R5)", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(0),
    }));
    const { module, instances } = makeFakeModule();
    const machine = createBrowserMachine(urls, {
      loadV86Module: async () => module,
    });
    await machine.boot();
    expect(instances).toHaveLength(1);
    const inst = instances[0] as FakeInstance;
    expect(inst.adapterDestroyed).toBe(true);
  });

  it("paces EDIT keys on the visible VGA page and restores shell input after exit", async () => {
    vi.stubGlobal("fetch", async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(0) }));
    const { module, instances } = makeFakeModule();
    const machine = createBrowserMachine(urls, { loadV86Module: async () => module });
    await machine.boot();
    const inst = instances[0]!;
    const sendKeys = vi.fn();
    inst.keyboard_send_scancodes = sendKeys;
    inst.read_memory = (_offset, length) => new Uint8Array(length);
    const pageOffset = 2000;
    let attribute = 0x1f;
    inst.v86 = { cpu: {
      devices: { vga: { start_address_latched: pageOffset } },
      read8: (address) => address < 0xb8000 + pageOffset * 2 ? 0x07 : address % 2 ? attribute : 65,
    } };
    expect(machine.screen().attrs).toBeUndefined();
    await expect(machine.type("ok\né")).rejects.toThrow(/printable US keyboard/);
    expect(sendKeys).not.toHaveBeenCalled();
    await machine.type("A B");
    await machine.press("alt+f");
    expect(sendKeys.mock.calls).toEqual([
      [textScancodes("A B"), 65],
      [scancodesForKeyName("alt+f"), 130],
    ]);
    attribute = 0x07;
    machine.screen();
    await machine.type("DIR");
    expect(inst.sentText).toEqual(["DIR"]);
  });

  it("keeps programmatic text working and never disables the keyboard (R5)", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      arrayBuffer: async () => new ArrayBuffer(0),
    }));
    const { module, instances } = makeFakeModule();
    const machine = createBrowserMachine(urls, {
      loadV86Module: async () => module,
      chunkIntervalMs: 0,
    });
    await machine.boot();
    await machine.type("INVENT");
    const inst = instances[0] as FakeInstance;
    expect(inst.sentText.join("")).toBe("INVENT");
    expect(inst.disableKeyboardCalled).toBe(false);
    expect(inst.setEnabledArg).toBeNull();
  });
});

// R1.2: nothing under src/browser/** may import a Node built-in, so the loader
// is safe in the browser. This grep-free guard reads the source and asserts no
// `node:` import appears.
describe("browser loader isolation (R1.2)", () => {
  const dir = fileURLToPath(new URL("../src/browser/", import.meta.url));

  function tsFiles(root: string): string[] {
    return readdirSync(root).flatMap((name) => {
      const full = path.join(root, name);
      if (statSync(full).isDirectory()) return tsFiles(full);
      return name.endsWith(".ts") ? [full] : [];
    });
  }

  it("imports no Node built-in anywhere under src/browser/**", () => {
    for (const file of tsFiles(dir)) {
      const source = readFileSync(file, "utf8");
      expect(source, `${file} must not import a Node built-in`).not.toMatch(
        /from\s+["']node:/,
      );
      expect(source).not.toMatch(/require\(["']node:/);
    }
  });
});
