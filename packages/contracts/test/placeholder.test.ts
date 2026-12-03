import { describe, it, expect } from "vitest";
import { contractsPackageName } from "../src/index.js";

describe("@ghost-exam/contracts shell", () => {
  it("exposes its package name", () => {
    expect(contractsPackageName).toBe("@ghost-exam/contracts");
  });
});
