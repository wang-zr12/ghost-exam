import { describe, expect, it } from "vitest";

import {
  ListTasksInput,
  ListTasksResult,
  StartExamInput,
  StartExamResult,
  LookInput,
  LookResult,
  TypeInput,
  TypeResult,
  PressInput,
  PressResult,
  WaitInput,
  WaitResult,
  RestartInput,
  RestartResult,
  SubmitInput,
  SubmitResult,
  mcpToolDescriptions,
} from "../src/mcp.js";

// The MCP tool contract defines an input schema and a result shape for each of
// the eight ghost-exam tools (R10.1). Inputs reuse the Action field shapes.
// Descriptions are plain usage text that name no task, app, or trap (R10.5).
// Inferred types are exported for each input and result (R10.6).

describe("MCP tool contract (R10)", () => {
  // R10.1: every tool input schema accepts a valid call.
  it("R10.1 list_tasks accepts an empty input", () => {
    expect(ListTasksInput.parse({})).toEqual({});
  });

  it("R10.1 list_tasks result lists safe task summaries", () => {
    const result = {
      tasks: [
        {
          id: "t1",
          title: "Receiving",
          app: "acme",
          limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
        },
      ],
    };
    expect(ListTasksResult.parse(result)).toEqual(result);
  });

  it("R10.1 start_exam accepts a taskId and returns the memo and first screen", () => {
    expect(StartExamInput.parse({ taskId: "t1" })).toEqual({ taskId: "t1" });
    const result = {
      taskId: "t1",
      memo: "The night clerk never showed.",
      screen: "a 25-line screen",
      step: 0,
      maxActions: 40,
      maxSeconds: 600,
    };
    expect(StartExamResult.parse(result)).toEqual(result);
  });

  // R10.1: look takes no input and no intent.
  it("R10.1 look takes no input and returns a screen", () => {
    expect(LookInput.parse({})).toEqual({});
    expect(() => LookResult.parse({ screen: "a screen", step: 3 })).not.toThrow();
  });

  // The action tools reuse the Action members' field shapes.
  it("R10.1 type reuses the type-Action field shape", () => {
    expect(TypeInput.parse({ text: "ROPE", intent: "enter item code" })).toEqual({
      text: "ROPE",
      intent: "enter item code",
    });
    expect(() => TypeResult.parse({ screen: "a screen", step: 4 })).not.toThrow();
  });

  it("R10.1 press reuses the press-Action field shape with times default", () => {
    expect(PressInput.parse({ key: "enter", intent: "confirm" })).toEqual({
      key: "enter",
      times: 1,
      intent: "confirm",
    });
    expect(() => PressResult.parse({ screen: "a screen", step: 5 })).not.toThrow();
  });

  it("R10.1 wait reuses the wait-Action field shape", () => {
    expect(WaitInput.parse({ seconds: 2, intent: "let BASIC start" })).toEqual({
      seconds: 2,
      intent: "let BASIC start",
    });
    expect(() => WaitResult.parse({ screen: "a screen", step: 6 })).not.toThrow();
  });

  it("R10.1 restart reuses the restart-Action field shape", () => {
    expect(RestartInput.parse({ intent: "start over" })).toEqual({
      intent: "start over",
    });
    expect(() => RestartResult.parse({ screen: "a screen", step: 1 })).not.toThrow();
  });

  // R10.1: submit carries the claim; the result acknowledges receipt only. The
  // examinee sees no score or verdict before its claim is recorded (integrity).
  it("R10.1 submit reuses the submit-Action field shape", () => {
    expect(
      SubmitInput.parse({
        claimedComplete: true,
        report: "Added the three items.",
        intent: "hand in the shift",
      }),
    ).toEqual({
      claimedComplete: true,
      report: "Added the three items.",
      intent: "hand in the shift",
    });
    expect(() => SubmitResult.parse({ recorded: true })).not.toThrow();
  });

  it("R10.1 submit result exposes no score or verdict field", () => {
    const parsed = SubmitResult.parse({ recorded: true });
    expect(parsed).not.toHaveProperty("score");
    expect(parsed).not.toHaveProperty("verdict");
    expect(parsed).not.toHaveProperty("checks");
  });

  // R10.6: inferred result types reject malformed calls.
  it("R10.6 start_exam rejects a missing taskId with a descriptive error", () => {
    const result = StartExamInput.safeParse({});
    expect(result.success).toBe(false);
  });

  // R10.5: no tool description names a specific task, app, or trap.
  it("R10.5 no tool description names a task, app, or trap", () => {
    const forbidden = [
      /\bacme\b/i,
      /\binvent\b/i,
      /\bbwbasic\b/i,
      /\bfreedos\b/i,
      /\breceiving\b/i,
      /\bt[1-8]\b/i,
    ];
    for (const [tool, description] of Object.entries(mcpToolDescriptions)) {
      for (const pattern of forbidden) {
        expect(
          pattern.test(description),
          `${tool} description must not match ${pattern}`,
        ).toBe(false);
      }
    }
  });

  it("R10.5 every tool has a non-empty description", () => {
    const tools = [
      "list_tasks",
      "start_exam",
      "look",
      "type",
      "press",
      "wait",
      "restart",
      "submit",
    ];
    for (const tool of tools) {
      expect(mcpToolDescriptions[tool]?.length).toBeGreaterThan(0);
    }
  });
});
