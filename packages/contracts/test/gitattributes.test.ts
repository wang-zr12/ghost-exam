import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Task 1.3: assert .gitattributes enforces the LF default, CRLF for the DOS-side
// text patterns under both the apps-1991 and exam trees, and binary handling for
// the disk/binary/wasm assets so nothing is line-ending normalized (R2.1–R2.3).

const attrsPath = fileURLToPath(
  new URL("../../../.gitattributes", import.meta.url),
);
const attrs = readFileSync(attrsPath, "utf8");

const escape = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Assert a line in .gitattributes starts with `pattern` (literal) and includes
// the given attribute token, regardless of the exact column spacing.
function hasRule(pattern: string, attr: string): boolean {
  const re = new RegExp(`(^|\\n)\\s*${escape(pattern)}\\s+.*\\b${escape(attr)}\\b`);
  return re.test(attrs);
}

describe("gitattributes line-ending and binary rules (R2)", () => {
  it("R2.1 normalizes text to LF by default", () => {
    expect(/(^|\n)\s*\*\s+text=auto\s+eol=lf/.test(attrs)).toBe(true);
  });

  it("R2.2 stores DOS-side text as CRLF under apps-1991/", () => {
    for (const ext of ["BAS", "BAT", "TXT", "SYS"]) {
      expect(
        hasRule(`apps-1991/**/*.${ext}`, "eol=crlf"),
        `missing apps-1991 CRLF rule for *.${ext}`,
      ).toBe(true);
    }
  });

  it("R2.2 stores DOS-side text as CRLF under exam/", () => {
    for (const ext of ["BAS", "BAT", "TXT", "SYS"]) {
      expect(
        hasRule(`exam/**/*.${ext}`, "eol=crlf"),
        `missing exam CRLF rule for *.${ext}`,
      ).toBe(true);
    }
  });

  it("R2.3 marks img, bin and wasm assets as binary", () => {
    for (const ext of ["img", "bin", "wasm"]) {
      expect(
        hasRule(`*.${ext}`, "binary"),
        `missing binary rule for *.${ext}`,
      ).toBe(true);
    }
  });
});
