// The 16 VGA text-mode attribute colors, exact values ported from the design
// system (R5.3, R15.3). These are used ONLY inside the CRT, never in the shell.
// Index order is the standard VGA attribute order: 0 black … 15 bright white.
export const VGA_PALETTE = [
  "#000000", // 0 black
  "#0000aa", // 1 blue
  "#00aa00", // 2 green
  "#00aaaa", // 3 cyan
  "#aa0000", // 4 red
  "#aa00aa", // 5 magenta
  "#aa5500", // 6 brown
  "#aaaaaa", // 7 light gray
  "#555555", // 8 dark gray
  "#5555ff", // 9 bright blue
  "#55ff55", // 10 bright green
  "#55ffff", // 11 bright cyan
  "#ff5555", // 12 bright red
  "#ff55ff", // 13 bright magenta
  "#ffff55", // 14 yellow
  "#ffffff", // 15 bright white
] as const;

// The default attribute for a Frame with no color layer: light gray (7) on
// black (0), the DOS text default. Used when `frame.attrs` is absent so a
// text-only trace renders in the authentic default rather than an invented one.
export const DEFAULT_FG = 7;
export const DEFAULT_BG = 0;

// Resolve a VGA attribute index (0..15) to its hex color. Out-of-range indices
// are clamped, so a malformed attribute can never crash the renderer.
export function vgaColor(index: number): string {
  const i = Math.max(0, Math.min(15, Math.trunc(index)));
  return VGA_PALETTE[i]!;
}
