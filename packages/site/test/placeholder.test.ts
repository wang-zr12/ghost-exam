import { describe, it, expect } from "vitest";
import { sitePackageName } from "../src/index.js";

describe("@ghost-exam/site shell", () => {
  it("exposes its package name", () => {
    expect(sitePackageName).toBe("@ghost-exam/site");
  });
});
