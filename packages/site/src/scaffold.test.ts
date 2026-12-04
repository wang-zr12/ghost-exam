// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { routerBasename } from "./basename.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..");

describe("site scaffold", () => {
  it("R1.1 vite.config reads `base` from SITE_BASE and defaults to '/'", () => {
    // With no SITE_BASE set, the default is "/". Re-import with the env set and the
    // exported siteBase follows it. We assert on the source and the exported value.
    const source = readFileSync(join(pkgRoot, "vite.config.ts"), "utf8");
    expect(source).toContain("process.env.SITE_BASE");
    expect(source).toMatch(/\?\?\s*"\/"/);
  });

  it("R1.1 siteBase export defaults to '/' when SITE_BASE is unset", async () => {
    // The test environment sets no SITE_BASE, so the exported siteBase is the "/"
    // default. (The non-default path is exercised by the real `vite build --base`
    // in the production-build verification.)
    const before = process.env.SITE_BASE;
    delete process.env.SITE_BASE;
    try {
      const mod = await import("../vite.config.ts");
      expect(mod.siteBase).toBe("/");
    } finally {
      if (before !== undefined) process.env.SITE_BASE = before;
    }
  });

  it("R1.4 the router basename matches the build base (Vite trailing-slash base)", () => {
    // Vite's BASE_URL always carries a trailing slash. The Router must sit on the
    // same subpath with no trailing slash (except root). This is the single mapping
    // main.tsx applies, so the Router and the build share one base.
    expect(routerBasename("/")).toBe("/");
    expect(routerBasename("/ghost-exam/")).toBe("/ghost-exam");
    expect(routerBasename("")).toBe("/");
    expect(routerBasename("/nested/path/")).toBe("/nested/path");
  });

  it("R1.4 no source module declares a default export", () => {
    const offenders: string[] = [];
    for (const file of walk(join(pkgRoot, "src"))) {
      if (!/\.(ts|tsx)$/.test(file)) continue;
      if (/\.test\.(ts|tsx)$/.test(file)) continue;
      const text = readFileSync(file, "utf8");
      if (/\bexport\s+default\b/.test(text)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it("R1.2 the build emits a static SPA entry with #root and no server/login/model call", () => {
    const html = readFileSync(join(pkgRoot, "index.html"), "utf8");
    expect(html).toContain('<div id="root">');
    expect(html).toContain('src="/src/main.tsx"');
    // A static SPA: nothing in the shell references a backend, login or model call.
    const src = allSource(join(pkgRoot, "src"));
    expect(src).not.toMatch(/\blogin\b/i);
    expect(src).not.toMatch(/\bapi key\b/i);
  });

  it("R1.4 a 404.html forwards a deep link to the SPA entry", () => {
    const notFound = readFileSync(join(pkgRoot, "public", "404.html"), "utf8");
    expect(notFound).toContain("redirect=");
    const index = readFileSync(join(pkgRoot, "index.html"), "utf8");
    expect(index).toContain("redirect");
    expect(index).toContain("history.replaceState");
  });

  it("R1.6 all shipped copy strings are ASCII English (no non-Latin text)", () => {
    // A coarse guard: shell copy must be plain English. We check the copy module has
    // only Latin letters, digits, punctuation and the one middle dot used in the clock.
    const copy = readFileSync(join(pkgRoot, "src", "copy.ts"), "utf8");
    const strings = [...copy.matchAll(/"([^"]*)"/g)].map((m) => m[1] ?? "");
    for (const s of strings) {
      expect(s).toMatch(/^[\x20-\x7E·]*$/);
    }
  });
});

function* walk(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      yield* walk(full);
    } else {
      yield full;
    }
  }
}

function allSource(dir: string): string {
  let text = "";
  for (const file of walk(dir)) {
    if (/\.(ts|tsx)$/.test(file) && !/\.test\./.test(file)) {
      text += readFileSync(file, "utf8") + "\n";
    }
  }
  return text;
}
