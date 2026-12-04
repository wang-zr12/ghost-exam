import { describe, it, expect } from "vitest";
import { REPO_URL, repoFileUrl } from "./repo.js";

describe("repo links", () => {
  it("REPO_URL is the exact public repository, not a bare github.com", () => {
    expect(REPO_URL).toBe("https://github.com/wang-zr12/ghost-exam");
    // Bare host (just "https://github.com/") would land on GitHub's home page,
    // not the project; guard against regressing to it.
    expect(REPO_URL).not.toBe("https://github.com/");
    expect(REPO_URL).not.toMatch(/^https:\/\/github\.com\/?$/);
  });

  it("repoFileUrl builds a default-branch blob link and trims a leading slash", () => {
    expect(repoFileUrl("runs/codex/t1/run-1.jsonl")).toBe(
      "https://github.com/wang-zr12/ghost-exam/blob/main/runs/codex/t1/run-1.jsonl",
    );
    expect(repoFileUrl("/exam/v1/t1-receiving.yaml")).toBe(
      "https://github.com/wang-zr12/ghost-exam/blob/main/exam/v1/t1-receiving.yaml",
    );
  });
});
