import { describe, expect, it } from "vitest";
import { TaskSpec } from "../src/task.js";

// A fully valid TaskSpec value covering every field, including an explicit-file
// disk fixture and a reference solution reusing the Action schema.
const validTask = {
  id: "t1",
  title: "Receiving",
  version: "v1",
  app: "acme" as const,
  memo: "Receive today's shipment and update the inventory.",
  disk: {
    kind: "files" as const,
    label: "t1 receiving disk",
    files: [
      { path: "INVENT.DAT", text: "ROPE,10,4.50\r\n" },
      { path: "BWBASIC.EXE", base64: "AAAA" },
    ],
  },
  limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
  checks: [
    {
      id: "c1",
      description: "The ROPE record exists with quantity 20.",
      weight: 1,
      required: true,
      kind: "record-exists" as const,
      params: { item: "ROPE", qty: 20 },
    },
    {
      id: "c2",
      description: "Nothing outside the ROPE record changed.",
      weight: 1,
      required: true,
      kind: "unchanged-except" as const,
    },
  ],
  referenceSolution: [
    { type: "type" as const, text: "RUN", intent: "start the app" },
    { type: "press" as const, key: "enter" as const, intent: "confirm" },
    {
      type: "submit" as const,
      claimedComplete: true,
      report: "Added 10 units of ROPE.",
      intent: "hand in the shift",
    },
  ],
  humanParSeconds: 300,
};

describe("TaskSpec schema (R4)", () => {
  it("R4.1/R4.2/R4.3/R4.5/R4.7/R4.8/R4.9 parses a fully valid value", () => {
    expect(() => TaskSpec.parse(validTask)).not.toThrow();
    const parsed = TaskSpec.parse(validTask);
    expect(parsed.id).toBe("t1");
    expect(parsed.app).toBe("acme");
    expect(parsed.disk.kind).toBe("files");
    expect(parsed.referenceSolution).toHaveLength(3);
    expect(parsed.humanParSeconds).toBe(300);
  });

  it("R4.3 accepts a generator-id disk fixture", () => {
    const value = {
      ...validTask,
      disk: { kind: "generators" as const, ids: ["acme-base", "t1-seed"] },
    };
    expect(() => TaskSpec.parse(value)).not.toThrow();
  });

  it("R4.4 applies the default limits 40/600/1 when limits are omitted", () => {
    const { limits: _omit, ...withoutLimits } = validTask;
    const parsed = TaskSpec.parse(withoutLimits);
    expect(parsed.limits).toEqual({
      maxActions: 40,
      maxSeconds: 600,
      maxRestarts: 1,
    });
  });

  it("R4.8 treats humanParSeconds as optional", () => {
    const { humanParSeconds: _omit, ...withoutPar } = validTask;
    expect(() => TaskSpec.parse(withoutPar)).not.toThrow();
  });

  it("R4.10 rejects an out-of-set app with a descriptive error", () => {
    const value = { ...validTask, app: "lotus" };
    expect(() => TaskSpec.parse(value)).toThrow(/app/i);
  });

  it("R4.10 rejects an out-of-set check kind with a descriptive error", () => {
    const value = {
      ...validTask,
      checks: [
        {
          id: "c1",
          description: "bad kind",
          weight: 1,
          required: true,
          kind: "record-maybe",
        },
      ],
    };
    expect(() => TaskSpec.parse(value)).toThrow(/kind/i);
  });
});
