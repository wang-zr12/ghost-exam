import { describe, expect, it } from "vitest";
import {
  isPlayable,
  machineBaseUrl,
  parseManifest,
  playableTasks,
} from "./taskManifest.js";

// R2.2 / R3.1 / R3.3: a fixture manifest marks t1 playable; an invalid entry
// fails validation with an actionable message; the machine base honours the
// Pages subpath.

const t1Entry = {
  id: "t1",
  title: "Receiving",
  memo: "Receive two items.",
  limits: { maxActions: 40, maxSeconds: 600, maxRestarts: 1 },
  examVersion: "v1.0",
  taskSha256: "a".repeat(64),
  diskSha256: "b".repeat(64),
  snapshotSha256: "c".repeat(64),
  state: "c".repeat(64) + ".state",
  disk: "t1/exam.img",
  grading: "t1/grade.json",
};

describe("taskManifest (R2.2, R3.1, R3.3)", () => {
  it("marks a complete t1 entry playable (R2.2)", () => {
    const manifest = parseManifest([t1Entry]);
    const playable = playableTasks(manifest);
    expect(playable).toHaveLength(1);
    expect(playable[0]!.entry.id).toBe("t1");
    expect(playable[0]!.playable).toBe(true);
    expect(isPlayable(t1Entry)).toBe(true);
  });

  it("rejects an invalid entry with an actionable message (R3.3)", () => {
    expect(() => parseManifest([{ ...t1Entry, id: "" }])).toThrow(
      /Invalid machine\/tasks\.json/,
    );
    expect(() => parseManifest([{ ...t1Entry, limits: {} }])).toThrow(
      /Invalid machine\/tasks\.json/,
    );
  });

  it("builds the machine base on a Pages subpath (R4.2)", () => {
    expect(machineBaseUrl("/")).toBe("/machine/");
    expect(machineBaseUrl("/ghost-exam/")).toBe("/ghost-exam/machine/");
  });
});
