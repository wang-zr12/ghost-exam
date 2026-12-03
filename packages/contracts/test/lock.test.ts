import { describe, expect, it } from "vitest";
import { LockFile } from "../src/lock.js";

// A lock file with one fully valid frozen entry.
const validLock = {
  version: "v1.0",
  tasks: [
    {
      taskId: "t1",
      taskSha256: "a".repeat(64),
      diskSha256: "b".repeat(64),
      frozenAt: "1991-10-31T23:47:00.000Z",
    },
  ],
};

describe("LockFile schema (R8)", () => {
  it("R8.1/R8.2/R8.3 parses a value with one or more valid entries", () => {
    const parsed = LockFile.parse(validLock);
    expect(parsed.version).toBe("v1.0");
    expect(parsed.tasks).toHaveLength(1);
    expect(parsed.tasks[0]?.taskId).toBe("t1");
    expect(parsed.tasks[0]?.taskSha256).toBe("a".repeat(64));
    expect(parsed.tasks[0]?.diskSha256).toBe("b".repeat(64));
  });

  it("R8.3 parses a value with several entries", () => {
    const value = {
      ...validLock,
      tasks: [
        validLock.tasks[0],
        {
          taskId: "t2",
          taskSha256: "c".repeat(64),
          diskSha256: "d".repeat(64),
          frozenAt: "1991-11-01T00:00:00.000Z",
        },
      ],
    };
    expect(LockFile.parse(value).tasks).toHaveLength(2);
  });

  it("R8.4 rejects an entry missing its task-file SHA-256 with a descriptive error", () => {
    const { taskSha256: _omit, ...entry } = validLock.tasks[0]!;
    const value = { ...validLock, tasks: [entry] };
    expect(() => LockFile.parse(value)).toThrow(/taskSha256/i);
  });

  it("R8.4 rejects an entry missing its disk-image SHA-256 with a descriptive error", () => {
    const { diskSha256: _omit, ...entry } = validLock.tasks[0]!;
    const value = { ...validLock, tasks: [entry] };
    expect(() => LockFile.parse(value)).toThrow(/diskSha256/i);
  });
});
