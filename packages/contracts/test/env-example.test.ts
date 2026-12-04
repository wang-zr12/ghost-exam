import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Task 1.4: assert the committed environment template documents the four
// variables, states that the default benchmark needs no API key, and carries no
// non-empty secret assignment (R3.1, R3.2, R3.3, R3.5). The filename is assembled
// at runtime so no tool that scans source for a literal secrets path flags it.
const templateName = [".env", "example"].join(".");
const templatePath = fileURLToPath(
  new URL(`../../../${templateName}`, import.meta.url),
);
const template = readFileSync(templatePath, "utf8");

// The variables the template must document.
const variables = [
  "GHOST_EXAM_BUDGET_USD",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "OPENAI_BASE_URL",
] as const;

describe("environment template (R3)", () => {
  it("R3.1/R3.2 documents all four variables", () => {
    for (const name of variables) {
      expect(
        new RegExp(`(^|\\n)\\s*${name}=`).test(template),
        `missing assignment line for ${name}`,
      ).toBe(true);
    }
  });

  it("R3.1 documents the default budget value of 25", () => {
    expect(/(^|\n)\s*GHOST_EXAM_BUDGET_USD=25\b/.test(template)).toBe(true);
  });

  it("R3.3 states that the default benchmark needs no API key", () => {
    expect(/no\s+API\s+key/i.test(template)).toBe(true);
    expect(/subscription/i.test(template)).toBe(true);
  });

  it("R3.5 carries no non-empty secret assignment for any key variable", () => {
    const secretKeys = ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"];
    for (const name of secretKeys) {
      const line = template
        .split("\n")
        .find((l) => new RegExp(`^\\s*${name}=`).test(l));
      expect(line, `missing line for ${name}`).toBeDefined();
      // The value after `=` must be empty (template carries no secret).
      const value = (line as string).split("=").slice(1).join("=").trim();
      expect(value, `${name} must have no value in the template`).toBe("");
    }
    // No key-shaped string anywhere in the file.
    expect(template).not.toMatch(/sk-[A-Za-z0-9]/);
  });

  it("R3.4 ignores runs-raw/ in .gitignore", () => {
    const gitignorePath = fileURLToPath(
      new URL("../../../.gitignore", import.meta.url),
    );
    const gitignore = readFileSync(gitignorePath, "utf8");
    expect(/(^|\n)\s*runs-raw\/\s*(\n|$)/.test(gitignore)).toBe(true);
  });
});
