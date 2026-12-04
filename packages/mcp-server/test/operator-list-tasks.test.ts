// Operator task list/choice fix (release blocker): design "Operator task
// list/choice fix"; R3.1, R3.3; harness unchanged R1.2.
//
// In operator mode `list_tasks` must return every validated `exam/v1` task's
// `id`, `title` and `limits`, loaded purely through the `@ghost-exam/exam` task
// loader, and an operator `start_exam` must build and trace the CHOSEN task
// (not a silent t1), erroring with an actionable message when no task is
// chosen. In harness mode `list_tasks` stays unregistered and the single locked
// task from `GHOST_EXAM_TASK` is served.

import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";
import { loadTask } from "@ghost-exam/exam";
import { createSessionWithDeps, type SessionDeps, type LoadedTask } from "../src/session.js";
import { createServer } from "../src/server.js";
import type { ServerConfig } from "../src/config.js";
import { resolveTaskFile } from "../src/task-resolve.js";
import { makeTestDeps, baseConfig } from "./helpers/session-harness.js";

const here = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(here, "..", "..", "..");
const EXAM_DIR = resolve(REPO_ROOT, "exam", "v1");

/** Operator-mode config: no locked task id (task chosen at start_exam). */
function operatorConfig(overrides: Partial<ServerConfig> = {}): ServerConfig {
  return baseConfig({ mode: "operator", taskId: null, ...overrides });
}

/**
 * Production-shaped deps that actually read `exam/v1`, so list/choice is proved
 * against the real frozen files, while the machine, grader and trace stay fake.
 */
function realLoaderDeps(overrides: Partial<SessionDeps> = {}): ReturnType<typeof makeTestDeps> {
  const base = makeTestDeps(overrides);
  const loadFromDir = (id: string): LoadedTask => {
    const path = resolveTaskFile(EXAM_DIR, id);
    const raw = readFileSync(path);
    const bytes = new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
    const spec = loadTask(raw.toString("utf8"), path);
    return { spec, bytes };
  };
  base.loadTask = (config, chosenTaskId) => {
    const id = chosenTaskId ?? config.taskId;
    if (id === null || id === undefined) {
      throw new Error("no task chosen");
    }
    return loadFromDir(id);
  };
  base.listTasks = () =>
    readdirSync(EXAM_DIR)
      .filter((n) => /^t\d+-.*\.ya?ml$/i.test(n))
      .map((n) => loadTask(readFileSync(resolve(EXAM_DIR, n), "utf8"), n))
      .map((spec) => ({ id: spec.id, title: spec.title, limits: spec.limits }))
      .sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));
  return base;
}

describe("operator list_tasks (R3.1, R3.3)", () => {
  it("R3.1 returns every validated exam/v1 task id, title and limits", async () => {
    const deps = realLoaderDeps();
    const session = await createSessionWithDeps(operatorConfig(), deps);
    const res = await session.invoke("list_tasks", {});
    await session.dispose();

    expect(res.isError).toBeFalsy();
    const payload = JSON.parse(res.text) as {
      tasks: { id: string; title: string; limits: Record<string, number> }[];
    };

    // Compare against the real frozen files, loaded purely through the loader.
    const expected = readdirSync(EXAM_DIR)
      .filter((n) => /^t\d+-.*\.ya?ml$/i.test(n))
      .map((n) => loadTask(readFileSync(resolve(EXAM_DIR, n), "utf8"), n));

    expect(payload.tasks.map((t) => t.id).sort()).toEqual(
      expected.map((t) => t.id).sort(),
    );
    for (const spec of expected) {
      const got = payload.tasks.find((t) => t.id === spec.id);
      expect(got, `task ${spec.id} present`).toBeDefined();
      expect(got!.title).toBe(spec.title);
      expect(got!.limits).toEqual({
        maxActions: spec.limits.maxActions,
        maxSeconds: spec.limits.maxSeconds,
        maxRestarts: spec.limits.maxRestarts,
      });
    }
    // It never leaks the memo or checks: only id/title/limits are present.
    for (const t of payload.tasks) {
      expect(Object.keys(t).sort()).toEqual(["id", "limits", "title"]);
    }
  });

  it("R1.2 harness mode: list_tasks is unregistered (absent from tools/list) and still errors if invoked", async () => {
    // Registration: the server must not register list_tasks in harness mode.
    const harness = createServer({
      config: baseConfig(),
      createSession: async () => ({ invoke: async () => ({ text: "" }), dispose: async () => {} }),
    });
    const names = await listRegisteredToolNames(harness);
    expect(names).not.toContain("list_tasks");
    expect(names.sort()).toEqual(
      ["look", "press", "restart", "start_exam", "submit", "type", "wait"].sort(),
    );

    // Even if reached, the session refuses list_tasks in harness mode.
    const deps = realLoaderDeps();
    const session = await createSessionWithDeps(baseConfig(), deps);
    const res = await session.invoke("list_tasks", {});
    await session.dispose();
    expect(res.isError).toBe(true);
    expect(res.text.toLowerCase()).toContain("not available");
  });

  it("R1.2 operator mode registers list_tasks (present in tools/list)", async () => {
    const operator = createServer({
      config: operatorConfig(),
      createSession: async () => ({ invoke: async () => ({ text: "" }), dispose: async () => {} }),
    });
    const names = await listRegisteredToolNames(operator);
    expect(names).toContain("list_tasks");
  });
});

describe("operator start_exam task choice (R3.1, R3.3)", () => {
  it("R3.1 starting a chosen task other than t1 (t6) builds t6, traces under t6", async () => {
    const built: string[] = [];
    const deps = realLoaderDeps({
      buildDisk: (task) => {
        built.push(task.id);
        return new Uint8Array([1]);
      },
    });
    const session = await createSessionWithDeps(operatorConfig(), deps);
    const res = await session.invoke("start_exam", { taskId: "t6" });
    await session.dispose();

    expect(res.isError).toBeFalsy();
    expect(built).toEqual(["t6"]);
    const header = JSON.parse(
      deps.trace.lines().find((l) => JSON.parse(l).kind === "header") as string,
    );
    expect(header.taskId).toBe("t6");
  });

  it("R3.3 operator start with no resolvable task choice errors and names list_tasks", async () => {
    const deps = realLoaderDeps();
    const session = await createSessionWithDeps(operatorConfig(), deps);
    const res = await session.invoke("start_exam", {});
    await session.dispose();

    expect(res.isError).toBe(true);
    expect(res.text.toLowerCase()).toContain("list_tasks");
    // No trace header was written for a non-started exam.
    expect(deps.trace.lines().some((l) => JSON.parse(l).kind === "header")).toBe(false);
  });

  it("R3.3 operator start with an invalid task id errors (validated through task-resolve)", async () => {
    const deps = realLoaderDeps();
    const session = await createSessionWithDeps(operatorConfig(), deps);
    const res = await session.invoke("start_exam", { taskId: "t999" });
    await session.dispose();
    expect(res.isError).toBe(true);
    expect(deps.trace.lines().some((l) => JSON.parse(l).kind === "header")).toBe(false);
  });
});

describe("harness start_exam is unchanged (R1.2)", () => {
  it("R1.2 harness mode serves the single locked task from the config (GHOST_EXAM_TASK)", async () => {
    // baseConfig is harness mode locked to t1; start_exam with no taskId uses it.
    const deps = realLoaderDeps();
    const session = await createSessionWithDeps(baseConfig(), deps);
    const res = await session.invoke("start_exam", {});
    await session.dispose();
    expect(res.isError).toBeFalsy();
    const header = JSON.parse(
      deps.trace.lines().find((l) => JSON.parse(l).kind === "header") as string,
    );
    expect(header.taskId).toBe("t1");
  });

  it("R1.2 harness mode ignores a stray start_exam taskId and keeps the locked task", async () => {
    const built: string[] = [];
    const deps = realLoaderDeps({
      buildDisk: (task) => {
        built.push(task.id);
        return new Uint8Array([1]);
      },
    });
    const session = await createSessionWithDeps(baseConfig(), deps);
    await session.invoke("start_exam", { taskId: "t6" });
    await session.dispose();
    // The locked t1 is served, not the stray t6.
    expect(built).toEqual(["t1"]);
  });
});

/** Enumerate the tool names a server registered, via the MCP server internals. */
async function listRegisteredToolNames(server: ReturnType<typeof createServer>): Promise<string[]> {
  // McpServer keeps registered tools on an internal registry; read it defensively.
  const anyServer = server as unknown as {
    _registeredTools?: Record<string, unknown>;
  };
  if (anyServer._registeredTools) {
    return Object.keys(anyServer._registeredTools);
  }
  throw new Error("could not read registered tools from the MCP server");
}
