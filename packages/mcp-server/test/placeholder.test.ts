import { describe, it, expect } from "vitest";
import { mcpServerPackageName } from "../src/index.js";

describe("@ghost-exam/mcp-server shell", () => {
  it("exposes its package name", () => {
    expect(mcpServerPackageName).toBe("@ghost-exam/mcp-server");
  });
});
