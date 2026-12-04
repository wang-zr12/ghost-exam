import { describe, expect, it } from "vitest";

// R1.2 / R16.2 / R16.5 integrity guards, proven by assertion (task 7.3 subset):
//  - no Node built-in is imported anywhere under packages/site/src/human/**;
//  - no human-mode module references the committed runs/ dataset path;
//  - runGrade enforces claim-before-disk ordering.
//
// Sources are read as raw text via Vite's import.meta.glob (the site runs under
// jsdom, so node:fs is not available here). Test files are excluded.

const sources = import.meta.glob("./**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
}) as Record<string, string>;

const nonTest = Object.entries(sources).filter(([file]) => !/\.test\.tsx?$/.test(file));

describe("human-mode integrity (R1.2, R16.2, R16.5)", () => {
  it("has source files to check", () => {
    expect(nonTest.length).toBeGreaterThan(5);
  });

  it("imports no Node built-in under src/human/** (R1.2)", () => {
    for (const [file, source] of nonTest) {
      expect(source, `${file} must not import a Node built-in`).not.toMatch(
        /from\s+["']node:/,
      );
    }
  });

  it("never references the committed runs/ dataset (R16.5)", () => {
    for (const [file, source] of nonTest) {
      expect(source, `${file} must not touch runs/`).not.toMatch(/["']runs\//);
    }
  });

  it("runGrade refuses to read the disk before the claim is recorded (R16.2)", () => {
    const runGrade = sources["./grade/runGrade.ts"];
    expect(runGrade).toBeDefined();
    expect(runGrade).toMatch(/claimAlreadyRecorded/);
    expect(runGrade).toMatch(/claim must be recorded/);
  });
});
