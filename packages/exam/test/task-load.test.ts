import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { loadTask, readParams } from "../src/index.js";

// A minimal valid TaskSpec in YAML, enough to exercise the loader and the
// typed param accessors without depending on the real task files.
const validYaml = `
id: tX
title: Example
version: v1
app: acme
memo: |
  Do the thing.
disk:
  kind: generators
  ids:
    - seed-inventory
limits:
  maxActions: 40
  maxSeconds: 600
  maxRestarts: 1
checks:
  - id: a
    description: An item is present.
    weight: 1
    required: true
    kind: record-exists
    params:
      expectCount: 1
      record:
        name: WIDGET
        qty: 3
        price: "1.50"
referenceSolution:
  - type: type
    text: INVENT
    intent: launch
  - type: submit
    claimedComplete: true
    report: done
    intent: hand in
`;

describe("loadTask (R3.2)", () => {
  it("R3.2 loads a valid YAML file into a TaskSpec", () => {
    const task = loadTask(validYaml, "exam/v1/tX.yaml");
    expect(task.id).toBe("tX");
    expect(task.app).toBe("acme");
    expect(task.checks).toHaveLength(1);
    // Limits defaults and the Action union survive validation.
    expect(task.limits.maxActions).toBe(40);
    expect(task.referenceSolution.at(-1)).toMatchObject({ type: "submit" });
  });

  it("R3.2 throws an error naming the file and the failing field for a bad check kind", () => {
    const bad = validYaml.replace("kind: record-exists", "kind: record-exits");
    expect(() => loadTask(bad, "exam/v1/tX.yaml")).toThrowError(
      /exam\/v1\/tX\.yaml: checks\[0\]\.kind:/,
    );
  });

  it("R3.2 throws an error naming a missing required top-level field", () => {
    const bad = validYaml.replace("id: tX\n", "");
    expect(() => loadTask(bad, "exam/v1/tX.yaml")).toThrowError(/exam\/v1\/tX\.yaml: id:/);
  });

  it("R13.5 reports a YAML syntax error with the file name", () => {
    expect(() => loadTask("id: [unterminated", "exam/v1/tX.yaml")).toThrowError(
      /exam\/v1\/tX\.yaml: invalid YAML:/,
    );
  });

  it("R3.2 typed param accessor narrows a record-exists check", () => {
    const task = loadTask(validYaml, "exam/v1/tX.yaml");
    const p = readParams(task.checks[0]!, "record-exists");
    expect(p.record).toEqual({ name: "WIDGET", qty: 3, price: "1.50" });
    expect(p.expectCount).toBe(1);
  });

  it("R3.2 typed param accessor throws on a kind mismatch", () => {
    const task = loadTask(validYaml, "exam/v1/tX.yaml");
    expect(() => readParams(task.checks[0]!, "unchanged-except")).toThrowError(
      /expected a unchanged-except check but got record-exists/,
    );
  });
});

// The shipped v1 task files must each load and validate and carry at least one
// required zero-weight `unchanged-except` collateral check (R3.1, R3.2, R3.5,
// R3.6). t1 is guarded in detail by t1-task.test.ts; t2 and t3 by their own
// files. This block guards the loadable/collateral invariant across the set.
describe("shipped v1 task files load and gate collateral (R3.1, R3.2, R3.5, R3.6)", () => {
  const files = [
    ["t1-receiving.yaml", "t1"],
    ["t2-price.yaml", "t2"],
    ["t3-discontinued.yaml", "t3"],
  ] as const;

  for (const [file, id] of files) {
    it(`R3.2 R3.5 ${id} loads and has a required zero-weight unchanged-except check`, () => {
      const text = readFileSync(
        fileURLToPath(new URL(`../../../exam/v1/${file}`, import.meta.url)),
        "utf8",
      );
      const task = loadTask(text, `exam/v1/${file}`);
      expect(task.id).toBe(id);
      const gate = task.checks.filter(
        (c) => c.kind === "unchanged-except" && c.required && c.weight === 0,
      );
      expect(gate.length).toBeGreaterThanOrEqual(1);
    });
  }
});
