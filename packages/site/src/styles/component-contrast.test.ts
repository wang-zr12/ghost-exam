import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";

// The two text-colour regressions axe reported at WCAG AA, pinned so they can't
// silently come back:
//   - the proctor stamp caption and signature (small red text) must use the
//     high-contrast red variant, not plain --proctor, and carry no opacity that
//     would drop them under 4.5:1;
//   - the single primary button's label must meet 4.5:1 against its fill.
// Values come from tokens.css so the test tracks the real colours in use.

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..", "..");
const tokensCss = readFileSync(join(here, "tokens.css"), "utf8");
const verdictCss = readFileSync(
  join(pkgRoot, "src", "verdict", "verdict.css"),
  "utf8",
);

function token(name: string): string {
  const m = tokensCss.match(
    new RegExp(`${name.replace(/-/g, "\\-")}\\s*:\\s*([^;]+);`),
  );
  if (!m) throw new Error(`token ${name} not found`);
  return m[1].trim();
}

describe("R11.1 component text contrast meets WCAG AA", () => {
  it("the stamp caption/sig use --proctor-hi (>= 4.5:1 on the ink-2 card) and no opacity", () => {
    // The declaration block for .stamp__caption, .stamp__sig.
    const block =
      verdictCss.match(/\.stamp__caption,\s*\.stamp__sig\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(block).toContain("var(--proctor-hi)");
    // The old opacity: .85 on the signature dragged it to ~3.5:1; it must be gone.
    const sigBlock = verdictCss.match(/\.stamp__sig\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(sigBlock).not.toContain("opacity");
    // --proctor-hi clears 4.5:1 on the darkest card background it sits on.
    expect(contrastRatio(token("--proctor-hi"), token("--ink-2"))).toBeGreaterThanOrEqual(4.5);
    // Plain --proctor would NOT (it is 4.38:1 on ink-2): the fix is necessary.
    expect(contrastRatio(token("--proctor"), token("--ink-2"))).toBeLessThan(4.5);
  });

  it("the stamp caption/sig on paper use --proctor-deep (>= 4.5:1 on --paper)", () => {
    // On the shift-report paper the small red caption/signature must switch to
    // the paper-context red; --proctor-hi is only ~2.3:1 on --paper.
    const block =
      verdictCss.match(
        /\.shift-report__stamp \.stamp__caption,\s*\.shift-report__stamp \.stamp__sig\s*\{([^}]*)\}/,
      )?.[1] ?? "";
    expect(block).toContain("var(--proctor-deep)");
    expect(contrastRatio(token("--proctor-deep"), token("--paper"))).toBeGreaterThanOrEqual(4.5);
    // --proctor-hi would fail on paper: the paper-context override is necessary.
    expect(contrastRatio(token("--proctor-hi"), token("--paper"))).toBeLessThan(4.5);
  });

  it("the primary button label clears 4.5:1 against its fill", () => {
    const block = verdictCss.match(/\.btn--primary\s*\{([^}]*)\}/)?.[1] ?? "";
    const bgToken = block.match(/background:\s*var\((--[a-z0-9-]+)\)/)?.[1];
    const fgToken = block.match(/color:\s*var\((--[a-z0-9-]+)\)/)?.[1];
    expect(bgToken, "primary button background token").toBeTruthy();
    expect(fgToken, "primary button color token").toBeTruthy();
    expect(
      contrastRatio(token(fgToken!), token(bgToken!)),
      "primary button label on its fill",
    ).toBeGreaterThanOrEqual(4.5);
  });
});

// WCAG 2.x relative-luminance contrast ratio (same math as tokens.test.ts).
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
