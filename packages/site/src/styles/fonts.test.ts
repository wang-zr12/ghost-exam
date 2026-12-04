import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..", "..");
const fontsCss = readFileSync(join(here, "fonts.css"), "utf8");
const indexHtml = readFileSync(join(pkgRoot, "index.html"), "utf8");

describe("self-hosted fonts", () => {
  it("R1.5 no third-party font request is issued at runtime", () => {
    expect(fontsCss).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    expect(indexHtml).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
    // Every @font-face src points at the site's own /fonts directory.
    const srcs = [...fontsCss.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1] ?? "");
    expect(srcs.length).toBeGreaterThan(0);
    for (const src of srcs) expect(src.startsWith("/fonts/")).toBe(true);
  });

  it("R12.4 only the VGA font uses font-display: block; the rest use swap", () => {
    const faces = fontsCss.split("@font-face").slice(1);
    for (const face of faces) {
      const isVga = /Px437 IBM VGA 8x16/.test(face);
      if (isVga) {
        expect(face).toMatch(/font-display:\s*block/);
      } else {
        expect(face).toMatch(/font-display:\s*swap/);
      }
    }
  });

  it("R1.5 the five families are declared and their files exist under public/fonts", () => {
    const families = [
      "IBM Plex Sans",
      "IBM Plex Sans Condensed",
      "IBM Plex Mono",
      "Courier Prime",
      "Px437 IBM VGA 8x16",
    ];
    for (const fam of families) {
      expect(fontsCss).toContain(`font-family: "${fam}"`);
    }
    const srcs = [...fontsCss.matchAll(/url\("\/fonts\/([^"]+)"\)/g)].map((m) => m[1] ?? "");
    for (const file of srcs) {
      expect(existsSync(join(pkgRoot, "public", "fonts", file)), file).toBe(true);
    }
  });

  it("R12.4 index.html preloads the VGA font and Plex Sans 600", () => {
    expect(indexHtml).toMatch(/rel="preload"[\s\S]*Px437_IBM_VGA_8x16\.woff/);
    expect(indexHtml).toMatch(/rel="preload"[\s\S]*plex-sans-600\.woff2/);
  });
});
