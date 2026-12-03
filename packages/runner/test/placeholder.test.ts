import { describe, it, expect } from "vitest";
import { runnerPackageName } from "../src/index.js";

describe("@ghost-exam/runner shell", () => {
  it("exposes its package name", () => {
    expect(runnerPackageName).toBe("@ghost-exam/runner");
  });
});
