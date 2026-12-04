import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Task 5.3: the isomorphism guard. It statically scans every source file under
// packages/contracts/src/** and fails if any of them imports a Node built-in or
// reaches for a Node-only global, so contracts stays Isomorphic_Code usable in
// both Node and the browser (R12.6, R14.3). It also asserts that every shared
// type is derived from a zod schema via z.infer, except the explicitly abstract,
// schema-less interface surfaces the spec mandates (R14.2).

const srcDir = fileURLToPath(new URL("../src", import.meta.url));

// Recursively list the .ts source files under packages/contracts/src.
function listSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      out.push(...listSources(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out;
}

const sources = listSources(srcDir).sort();

// Named bare-import Node built-ins, in case a file imports one without the
// `node:` prefix. The guard flags both forms.
const nodeBuiltins = [
  "assert",
  "buffer",
  "child_process",
  "cluster",
  "crypto",
  "dgram",
  "dns",
  "events",
  "fs",
  "http",
  "http2",
  "https",
  "module",
  "net",
  "os",
  "path",
  "process",
  "querystring",
  "readline",
  "stream",
  "timers",
  "tls",
  "tty",
  "url",
  "util",
  "v8",
  "vm",
  "worker_threads",
  "zlib",
];

// Node-only globals that must never appear as a bare identifier in src.
const nodeGlobals = [
  "process",
  "Buffer",
  "__dirname",
  "__filename",
  "require",
  "global",
];

// Strip line and block comments so a comment that mentions, say, "node:" or
// "process" does not trip the scan.
function stripComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");
}

describe("Contracts isomorphism guard (R12.6, R14.2, R14.3)", () => {
  it("R12.6 finds source files to scan", () => {
    expect(sources.length).toBeGreaterThan(0);
  });

  it("R12.6/R14.3 imports no Node built-in module in any src file", () => {
    const offenders: string[] = [];
    for (const file of sources) {
      const code = stripComments(readFileSync(file, "utf8"));
      // Any `node:` specifier is a Node built-in by definition.
      if (/from\s+["']node:/.test(code) || /import\s+["']node:/.test(code)) {
        offenders.push(`${file}: imports a node: built-in`);
      }
      for (const mod of nodeBuiltins) {
        const bare = new RegExp(
          `from\\s+["']${mod}["']|import\\s+["']${mod}["']|require\\(\\s*["']${mod}["']`,
        );
        if (bare.test(code)) {
          offenders.push(`${file}: imports the bare Node built-in "${mod}"`);
        }
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("R14.3 uses no Node-only global in any src file", () => {
    const offenders: string[] = [];
    for (const file of sources) {
      const code = stripComments(readFileSync(file, "utf8"));
      for (const g of nodeGlobals) {
        // Word-boundary match so, for example, `processRecord` does not match
        // `process`.
        const re = new RegExp(`(^|[^.\\w])${g}\\b`);
        if (re.test(code)) {
          offenders.push(`${file}: uses the Node-only global "${g}"`);
        }
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });

  it("R14.2 derives every schema-backed type via z.infer", () => {
    // Every `export type X = ...` must either infer from a zod schema, re-export
    // a type-only binding, or be one of the abstract interface / helper surfaces
    // the spec defines without a schema (the FAT12 interface in R12 and the
    // derived Agreement label used by the pure verdict helper).
    const schemaless = new Set([
      // fat12.ts: the abstract isomorphic FAT12 interface (R12.1 mandates it has
      // no concrete implementation and thus no zod schema).
      "Geometry",
      "FileEntry",
      "BuildImageOptions",
      "ReadImageResult",
      "RewriteImageOps",
      "BuildImage",
      "ReadImage",
      "RewriteImage",
      // verdict.ts: the four agreement labels the pure helper returns.
      "Agreement",
      "ClaimFlag",
    ]);
    const offenders: string[] = [];
    for (const file of sources) {
      const code = stripComments(readFileSync(file, "utf8"));
      // Match `export type Name =` and `type Name =` declarations, skipping
      // type-only re-exports (`export type { ... } from`).
      const decl = /(?:^|\n)\s*(?:export\s+)?type\s+([A-Za-z0-9_]+)\s*(?:<[^>]*>)?\s*=\s*([^\n;]+)/g;
      let m: RegExpExecArray | null;
      while ((m = decl.exec(code)) !== null) {
        const name = m[1];
        const rhs = m[2].trim();
        // `export type { ... }` re-exports have no name captured here; a block
        // re-export starts with `{`, which this regex does not match. Interface
        // and schema-less surfaces are allowlisted by name.
        if (rhs.startsWith("z.infer")) continue;
        if (schemaless.has(name)) continue;
        offenders.push(`${file}: type "${name}" is not z.infer and not allowlisted`);
      }
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});
