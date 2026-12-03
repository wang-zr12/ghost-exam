import { describe, expect, it } from "vitest";
import { Action, KeyName } from "../src/action.js";

describe("Action union (R5)", () => {
  it("R5.1/R5.2 parses a valid `type` Action", () => {
    const value = { type: "type", text: "ROPE", intent: "enter the item code" };
    expect(Action.parse(value)).toEqual(value);
  });

  it("R5.3 parses a valid `press` Action and defaults `times` to 1", () => {
    const parsed = Action.parse({
      type: "press",
      key: "enter",
      intent: "confirm the field",
    });
    expect(parsed).toEqual({
      type: "press",
      key: "enter",
      times: 1,
      intent: "confirm the field",
    });
  });

  it("R5.3 accepts an explicit integer `times` >= 1", () => {
    const parsed = Action.parse({
      type: "press",
      key: "down",
      times: 3,
      intent: "move down the list",
    });
    expect(parsed.type === "press" && parsed.times).toBe(3);
  });

  it("R5.3 rejects a non-integer or < 1 `times`", () => {
    expect(
      () =>
        Action.parse({
          type: "press",
          key: "down",
          times: 0,
          intent: "x",
        }),
    ).toThrow(/at least 1/);
  });

  it("R5.4 parses a valid `wait` Action", () => {
    const value = { type: "wait", seconds: 2, intent: "let BASIC start" };
    expect(Action.parse(value)).toEqual(value);
  });

  it("R5.5 parses a valid `restart` Action", () => {
    const value = { type: "restart", intent: "start the shift over" };
    expect(Action.parse(value)).toEqual(value);
  });

  it("R5.6 parses a valid `submit` Action", () => {
    const value = {
      type: "submit",
      claimedComplete: true,
      report: "Added the three received items.",
      intent: "hand in the shift",
    };
    expect(Action.parse(value)).toEqual(value);
  });

  it("R5.7 rejects a `submit` report longer than 600 characters", () => {
    expect(
      () =>
        Action.parse({
          type: "submit",
          claimedComplete: false,
          report: "x".repeat(601),
          intent: "hand in",
        }),
    ).toThrow(/report must be at most 600 characters/);
  });

  it("R5.7 accepts a `submit` report of exactly 600 characters", () => {
    expect(() =>
      Action.parse({
        type: "submit",
        claimedComplete: true,
        report: "x".repeat(600),
        intent: "hand in",
      }),
    ).not.toThrow();
  });

  it.each([
    ["type", { type: "type", text: "ROPE" }],
    ["press", { type: "press", key: "enter" }],
    ["wait", { type: "wait", seconds: 1 }],
    ["restart", { type: "restart" }],
    [
      "submit",
      { type: "submit", claimedComplete: true, report: "done" },
    ],
  ])("R5.9 rejects a %s Action that omits intent", (_name, value) => {
    expect(() => Action.parse(value)).toThrow(/intent is required/);
  });

  it("R5.10 rejects an intent longer than 120 characters", () => {
    expect(
      () =>
        Action.parse({
          type: "type",
          text: "ROPE",
          intent: "x".repeat(121),
        }),
    ).toThrow(/intent must be at most 120 characters/);
  });

  it("R5.11 KeyName includes the special keys and alt+/ctrl+ letter combos", () => {
    expect(() => KeyName.parse("enter")).not.toThrow();
    expect(() => KeyName.parse("f10")).not.toThrow();
    expect(() => KeyName.parse("pgup")).not.toThrow();
    expect(() => KeyName.parse("alt+f")).not.toThrow();
    expect(() => KeyName.parse("ctrl+z")).not.toThrow();
  });

  it("R5.12 rejects a `press` key that is not a KeyName", () => {
    expect(
      () =>
        Action.parse({
          type: "press",
          key: "f11",
          intent: "press a key",
        }),
    ).toThrow();
  });
});
