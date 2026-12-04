// Session lifecycle state machine and counting (R2.1-R2.4, R4.1, R4.4).
//
// These run against the injected fake machine, in-memory trace sink, stub grader
// and controllable clock, so the whole control flow is provable with no emulator.

import { describe, it, expect } from "vitest";
import {
  createSessionWithDeps,
  type SessionDeps,
} from "../src/session.js";
import type { ServerConfig } from "../src/config.js";
import { makeTestDeps, baseConfig } from "./helpers/session-harness.js";

async function newSession(
  overrides?: Partial<SessionDeps>,
  config: ServerConfig = baseConfig(),
) {
  const deps = makeTestDeps(overrides);
  const session = await createSessionWithDeps(config, deps);
  return { session, deps };
}

describe("session lifecycle (R2)", () => {
  it("rejects a whole nonprintable editor payload before typing and keeps the session open", async () => {
    const { session, deps } = await newSession();
    await session.invoke("start_exam", {});
    Object.defineProperty(deps.machine, "inEditorMode", { value: true });
    const invalid = await session.invoke("type", { text: "first\nlast", intent: "Enter two lines" });
    expect(invalid.isError).toBe(true);
    expect(invalid.text).toContain("Press Enter separately");
    expect(deps.machine.typed).toEqual([]);
    const valid = await session.invoke("type", { text: "first", intent: "Enter one line" });
    expect(valid.isError).toBeFalsy();
    expect(valid.text).toContain("step=1/");
    expect(deps.machine.typed).toEqual(["first"]);
    expect((await session.invoke("press", { key: "enter", intent: "End the line" })).isError).toBeFalsy();
    await session.dispose();
  });

  it("R2.2 an acting tool before start_exam reports no exam in progress", async () => {
    const { session } = await newSession();
    const r = await session.invoke("look", {});
    expect(r.isError).toBe(true);
    expect(r.text.toLowerCase()).toContain("no exam is in progress");
    await session.dispose();
  });

  it("R2.1 R2.3 a second start_exam is refused without touching the running session", async () => {
    const { session, deps } = await newSession();
    const first = await session.invoke("start_exam", {});
    expect(first.isError).toBeFalsy();
    const bootsAfterFirst = deps.machine.bootCount;
    const second = await session.invoke("start_exam", {});
    expect(second.isError).toBe(true);
    expect(second.text.toLowerCase()).toContain("already");
    // The running session was not rebooted or replaced.
    expect(deps.machine.bootCount).toBe(bootsAfterFirst);
    await session.dispose();
  });

  it("R2.4 after the session has ended every exam tool reports the exam is over", async () => {
    const { session } = await newSession();
    await session.invoke("start_exam", {});
    const submitted = await session.invoke("submit", {
      claimedComplete: true,
      report: "done",
      intent: "hand in",
    });
    expect(submitted.text).toBe("Submitted.");
    for (const tool of ["look", "type", "press", "wait", "restart", "submit"] as const) {
      const r = await session.invoke(tool, { text: "x", intent: "y", key: "enter", seconds: 1, claimedComplete: true, report: "r" });
      expect(r.isError).toBe(true);
      expect(r.text.toLowerCase()).toContain("exam is over");
    }
    await session.dispose();
  });
});

describe("action counting (R4.1)", () => {
  it("R4.1 look does not count while type/press/wait count", async () => {
    const { session } = await newSession();
    await session.invoke("start_exam", {});

    // look never counts.
    const look = await session.invoke("look", {});
    expect(look.text.split("\n")[25]).toContain("step=0/40");

    await session.invoke("type", { text: "A", intent: "a" });
    const afterType = await session.invoke("look", {});
    expect(afterType.text.split("\n")[25]).toContain("step=1/40");

    await session.invoke("press", { key: "enter", intent: "b" });
    await session.invoke("wait", { seconds: 1, intent: "c" });
    const afterThree = await session.invoke("look", {});
    expect(afterThree.text.split("\n")[25]).toContain("step=3/40");
    await session.dispose();
  });
});
