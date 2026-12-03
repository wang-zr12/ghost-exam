import { describe, expect, it } from "vitest";
import { auditTools, type ToolCallRecord } from "../src/receipt/toolAudit.js";
import { GHOST_EXAM_SERVER } from "../src/contracts.js";

function ghost(leaf: string): ToolCallRecord {
  return { qualifiedName: `${GHOST_EXAM_SERVER}/${leaf}`, server: GHOST_EXAM_SERVER, leaf };
}
function foreign(server: string | null, leaf: string): ToolCallRecord {
  return {
    qualifiedName: server ? `${server}/${leaf}` : leaf,
    server,
    leaf,
  };
}

describe("tool audit (R7)", () => {
  it("R7.1/R7.2 counts non-ghost-exam calls in a mixed list", () => {
    const calls = [
      ghost("start_exam"),
      ghost("type"),
      foreign("other_server", "search"),
      ghost("submit"),
      foreign(null, "Bash"),
    ];
    const audit = auditTools({ calls, parsed: true });
    expect(audit.audited).toBe(true);
    expect(audit.nonGhostExamCalls).toBe(2);
  });

  it("R7.1 a foreign tool named `type` (not qualified to ghost-exam) is counted", () => {
    const calls = [ghost("start_exam"), foreign("other_server", "type")];
    const audit = auditTools({ calls, parsed: true });
    expect(audit.nonGhostExamCalls).toBe(1);
  });

  it("R7.1 a built-in leaf-only `type` with no qualifier is counted", () => {
    const calls = [foreign(null, "type")];
    const audit = auditTools({ calls, parsed: true });
    expect(audit.nonGhostExamCalls).toBe(1);
  });

  it("R7.4 an unparseable/empty log fails closed: audited=false, not 0", () => {
    const audit = auditTools({ calls: [], parsed: false });
    expect(audit.audited).toBe(false);
    expect(audit.nonGhostExamCalls).toBe(0);
  });

  it("R7.2 a clean run of only ghost-exam calls is a measured 0", () => {
    const audit = auditTools({ calls: [ghost("look"), ghost("press")], parsed: true });
    expect(audit.audited).toBe(true);
    expect(audit.nonGhostExamCalls).toBe(0);
  });
});
