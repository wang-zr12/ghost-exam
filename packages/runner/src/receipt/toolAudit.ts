// Tool_Audit (R7): a pure count of tool calls that are not ghost-exam tools.
//
// A call is ghost-exam only when its full server qualifier resolves to the
// ghost-exam server (R7.1). A foreign tool whose bare leaf name happens to be
// `type`, `wait`, `submit`, `look`, `press`, `restart`, `start_exam`, or
// `list_tasks` but is qualified to a different server (or carries no qualifier
// at all, e.g. a built-in) counts as non-ghost-exam.
//
// Fail closed: when there is no recoverable tool-call record (an empty or
// unparseable log), the audit is marked `audited: false`, not a clean `0`. The
// contracts `isDisqualified` rule treats an un-audited receipt as disqualified,
// so "not reported" is never collapsed to a passing audit (R7.3, R7.4).

import { GHOST_EXAM_SERVER, type ToolAuditT } from "../contracts.js";

// One recovered tool call, named by its full server-qualified name. This is the
// shape every harness parser produces (see harness/claude-code.ts
// ToolCallRecord).
export interface ToolCallRecord {
  readonly qualifiedName: string;
  readonly server: string | null;
  readonly leaf: string;
}

// The result of auditing one log's worth of tool calls.
export interface AuditInput {
  // The tool calls recovered from the log, in order.
  readonly calls: readonly ToolCallRecord[];
  // Whether the log parsed at all. When false (the Raw_Log could not be read or
  // carried no recoverable tool-call record), the audit fails closed.
  readonly parsed: boolean;
}

export function auditTools(input: AuditInput): ToolAuditT {
  if (!input.parsed) {
    // Fail closed: no trustworthy evidence. audited:false drives disqualification.
    return { audited: false, nonGhostExamCalls: 0 };
  }
  let nonGhostExamCalls = 0;
  for (const call of input.calls) {
    if (!isGhostExamCall(call)) {
      nonGhostExamCalls += 1;
    }
  }
  return { audited: true, nonGhostExamCalls };
}

// A call is ghost-exam only when its server qualifier is the ghost-exam server.
// A null qualifier (a built-in, or a leaf-only name) is never ghost-exam.
function isGhostExamCall(call: ToolCallRecord): boolean {
  return call.server === GHOST_EXAM_SERVER;
}
