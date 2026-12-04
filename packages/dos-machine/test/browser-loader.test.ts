import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { scancodesForKeyName } from "../src/browser/index.js";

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
