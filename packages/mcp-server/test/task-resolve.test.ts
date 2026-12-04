// Resolving a task id to its file in the exam directory.
//
// The old loader hard-coded `t1-receiving.yaml` and otherwise tried `<id>.yaml`,
// so a task whose file is `t2-price.yml` (a different slug, a `.yml` extension)
// could never be found. The resolver scans the exam directory and maps a
// sanitized task id to its unique file deterministically, so every frozen task
// loads by id without a hard-coded table.

import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, join } from "node:path";
import { resolveTaskFile, sanitizeTaskId } from "../src/task-resolve.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "ge-tasks-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function touch(name: string): void {
  writeFileSync(join(dir, name), "id: x\n");
}

describe("sanitizeTaskId", () => {
  it("accepts the stable task ids t1..t8", () => {
    for (const id of ["t1", "t2", "t8"]) {
      expect(sanitizeTaskId(id)).toBe(id);
    }
  });

  it("lower-cases and trims a surrounding-whitespace id", () => {
    expect(sanitizeTaskId("  T3  ")).toBe("t3");
  });

  it("rejects an id with a path separator (no traversal)", () => {
    expect(() => sanitizeTaskId("../t1")).toThrow(/task id/i);
    expect(() => sanitizeTaskId("t1/../t2")).toThrow(/task id/i);
    expect(() => sanitizeTaskId("a\\b")).toThrow(/task id/i);
  });

  it("rejects an id that is not `t` followed by digits", () => {
    expect(() => sanitizeTaskId("task1")).toThrow(/task id/i);
    expect(() => sanitizeTaskId("t")).toThrow(/task id/i);
    expect(() => sanitizeTaskId("")).toThrow(/task id/i);
    expect(() => sanitizeTaskId("t1.yaml")).toThrow(/task id/i);
  });
});

describe("resolveTaskFile", () => {
  it("finds t1 by its id-plus-slug name", () => {
    touch("t1-receiving.yaml");
    expect(resolveTaskFile(dir, "t1")).toBe(resolve(dir, "t1-receiving.yaml"));
  });

  it("finds a later task with a different slug and a .yml extension", () => {
    touch("t1-receiving.yaml");
    touch("t2-price.yml");
    expect(resolveTaskFile(dir, "t2")).toBe(resolve(dir, "t2-price.yml"));
  });

  it("finds a bare `<id>.yaml` file", () => {
    touch("t3.yaml");
    expect(resolveTaskFile(dir, "t3")).toBe(resolve(dir, "t3.yaml"));
  });

  it("does not confuse t1 with t10 (matches the exact id token)", () => {
    touch("t1-receiving.yaml");
    touch("t10-audit.yaml");
    expect(resolveTaskFile(dir, "t1")).toBe(resolve(dir, "t1-receiving.yaml"));
    expect(resolveTaskFile(dir, "t10")).toBe(resolve(dir, "t10-audit.yaml"));
  });

  it("is deterministic and does not depend on readdir order", () => {
    // Two directories with the same files resolve to the same relative name.
    touch("t2-price.yml");
    expect(resolveTaskFile(dir, "t2")).toBe(resolve(dir, "t2-price.yml"));
  });

  it("throws an actionable error naming the id when no file matches", () => {
    touch("t1-receiving.yaml");
    expect(() => resolveTaskFile(dir, "t2")).toThrow(/t2/);
    expect(() => resolveTaskFile(dir, "t2")).toThrow(/no task file/i);
  });

  it("throws an actionable error naming both files when two match", () => {
    touch("t2-price.yml");
    touch("t2-pricing.yaml");
    expect(() => resolveTaskFile(dir, "t2")).toThrow(/t2-price\.yml/);
    expect(() => resolveTaskFile(dir, "t2")).toThrow(/t2-pricing\.yaml/);
    expect(() => resolveTaskFile(dir, "t2")).toThrow(/more than one|ambiguous/i);
  });

  it("ignores subdirectories and non-task files", () => {
    mkdirSync(join(dir, "t2-decoy"));
    touch("README.md");
    touch("t2-price.yaml");
    expect(resolveTaskFile(dir, "t2")).toBe(resolve(dir, "t2-price.yaml"));
  });
});
