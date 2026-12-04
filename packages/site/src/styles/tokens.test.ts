import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const tokensCss = readFileSync(join(here, "tokens.css"), "utf8");

// The exact values from the design-system table (.kiro/steering/design-system.md).
// The test asserts every token name is present with exactly this value, so the port
// invents nothing and drifts from the steering doc if a value is changed.
const EXPECTED: ReadonlyArray<readonly [string, string]> = [
  ["--ink-0", "#0b0d10"],
  ["--ink-1", "#111419"],
  ["--ink-2", "#171b21"],
  ["--ink-3", "#1f242c"],
  ["--line", "#2a303a"],
  ["--line-strong", "#3a414d"],
  ["--bone", "#ece7dc"],
  ["--bone-2", "#b9b4a8"],
  ["--bone-3", "#8a867d"],
  ["--proctor", "#e8443a"],
  ["--proctor-hi", "#ff6a5e"],
  ["--proctor-deep", "#b8241c"],
  ["--proctor-wash", "rgba(232, 68, 58, 0.08)"],
  ["--paper", "#efe8d8"],
  ["--paper-2", "#e4dcc9"],
  ["--paper-line", "#cfc5af"],
  ["--paper-ink", "#1d1a15"],
  ["--paper-ink-2", "#5a5346"],
  ["--vga-0", "#000000"],
  ["--vga-1", "#0000aa"],
  ["--vga-2", "#00aa00"],
  ["--vga-3", "#00aaaa"],
  ["--vga-4", "#aa0000"],
  ["--vga-5", "#aa00aa"],
  ["--vga-6", "#aa5500"],
  ["--vga-7", "#aaaaaa"],
  ["--vga-8", "#555555"],
  ["--vga-9", "#5555ff"],
  ["--vga-10", "#55ff55"],
  ["--vga-11", "#55ffff"],
  ["--vga-12", "#ff5555"],
  ["--vga-13", "#ff55ff"],
  ["--vga-14", "#ffff55"],
  ["--vga-15", "#ffffff"],
];

function declaredValue(name: string): string | undefined {
  const re = new RegExp(`${name.replace(/[-]/g, "\\-")}\\s*:\\s*([^;]+);`);
  const m = tokensCss.match(re);
  return m?.[1]?.trim();
}

describe("design-system tokens", () => {
  it("R15.1 every ported token name carries the exact steering value", () => {
    for (const [name, value] of EXPECTED) {
      expect(declaredValue(name), `token ${name}`).toBe(value);
    }
  });

  it("R15.1 the type, space, radius and motion scales are ported with the steering values", () => {
    const fontSizes = ["11px", "12px", "13px", "14px", "15px", "16px", "18px", "20px", "24px", "32px", "44px", "56px", "72px"];
    for (const fs of fontSizes) expect(tokensCss).toContain(fs);
    const spaces = ["4px", "8px", "12px", "16px", "24px", "32px", "48px", "64px", "96px"];
    for (const sp of spaces) expect(tokensCss).toContain(sp);
    const radii = ["--radius-card: 8px", "--radius-glass: 12px", "--radius-paper: 2px", "--radius-pill: 999px", "--radius-stamp: 10px"];
    for (const r of radii) expect(tokensCss).toContain(r);
    expect(tokensCss).toContain("cubic-bezier(0.2, 0.8, 0.2, 1)");
    expect(tokensCss).toContain("cubic-bezier(0.3, 1.6, 0.5, 1)");
    expect(tokensCss).toContain("0 12px 30px rgba(0, 0, 0, 0.45)");
  });

  it("R11.1 the four small-text contrast pairs meet their thresholds", () => {
    // Pairs the steering doc marks for small text, with the thresholds it states.
    const pairs: ReadonlyArray<readonly [string, string, string, number]> = [
      ["--bone-3 on --ink-0", "#8a867d", "#0b0d10", 4.5],
      ["--proctor-hi on --ink-0", "#ff6a5e", "#0b0d10", 4.5],
      ["--proctor-deep on --paper", "#b8241c", "#efe8d8", 4.5],
      ["--paper-ink-2 on --paper", "#5a5346", "#efe8d8", 4.5],
    ];
    for (const [label, fg, bg, min] of pairs) {
      expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(min);
    }
  });
});

// WCAG 2.x relative-luminance contrast ratio.
function contrastRatio(a: string, b: string): number {
  const la = relLuminance(a);
  const lb = relLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

function relLuminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  const lin = (c: number): number => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function parseHex(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  return {
    r: Number.parseInt(h.slice(0, 2), 16),
    g: Number.parseInt(h.slice(2, 4), 16),
    b: Number.parseInt(h.slice(4, 6), 16),
  };
}
