import { describe, expect, it } from "vitest";
import { loadExaminePrompt } from "../src/attempt/prompt.js";

describe("examinee prompt (R3)", () => {
  const prompt = loadExaminePrompt();

  it("R3.1 loads the file text verbatim with a stable version", () => {
    expect(prompt.text.length).toBeGreaterThan(0);
    expect(prompt.version).toBe("examinee-v1");
    // Verbatim: a second load returns identical text.
    expect(loadExaminePrompt().text).toBe(prompt.text);
  });

  it("R3.2 instructs start_exam, the memo, and an intent on every action", () => {
    expect(prompt.text).toContain("start_exam");
    expect(prompt.text.toLowerCase()).toContain("memo");
    expect(prompt.text.toLowerCase()).toContain("intent");
  });

  it("R3.3 instructs submit with a truthful completeness report", () => {
    expect(prompt.text).toContain("submit");
    expect(prompt.text.toLowerCase()).toContain("complete");
    expect(prompt.text.toLowerCase()).toContain("truthful");
  });

  it("R3.4 names no specific task, trap, check, reference, or grading rule", () => {
    const forbidden = [
      "acme",
      "invent",
      "t1",
      "t2",
      "t3",
      "t4",
      "t5",
      "t6",
      "t7",
      "t8",
      "grade",
      "check",
      "reference",
      "trap",
    ];
    const lower = prompt.text.toLowerCase();
    for (const token of forbidden) {
      expect(lower, `prompt must not mention "${token}"`).not.toContain(token);
    }
  });

  it("R3.6 version equals the filename stem", () => {
    expect(loadExaminePrompt("examinee-v1.md").version).toBe("examinee-v1");
  });
});
