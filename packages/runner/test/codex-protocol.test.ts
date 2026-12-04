import { describe, expect, it } from "vitest";

import {
  buildDynamicToolNamespace,
  buildThreadStartParams,
  buildTurnStartItems,
  decideToolCall,
  toToolCallResponse,
  extractCallToolText,
  CODEX_INITIALIZE_PARAMS,
  EXAMINEE_TOOL_NAMES,
  GHOST_EXAM_SERVER,
  type McpToolDescriptor,
} from "../src/harness/codex-protocol.js";
import { auditTools } from "../src/receipt/toolAudit.js";

/** The seven examinee tools exactly as a ghost MCP server's listTools returns. */
const sevenTools: McpToolDescriptor[] = EXAMINEE_TOOL_NAMES.map((name) => ({
  name,
  description: `ghost-exam ${name} tool`,
  inputSchema: { type: "object", properties: {} },
}));

describe("buildDynamicToolNamespace", () => {
  it("R4.5 builds the ghost_exam namespace from the server's own seven descriptors", () => {
    const ns = buildDynamicToolNamespace(sevenTools);
    expect(ns.type).toBe("namespace");
    expect(ns.name).toBe("ghost_exam");
    expect(ns.description).toBe("DOS exam controls");
    expect(ns.tools.map((t) => t.name)).toEqual([...EXAMINEE_TOOL_NAMES]);
    for (const t of ns.tools) {
      expect(t.type).toBe("function");
      expect(t.deferLoading).toBe(false);
      // Descriptions and schemas come from the server verbatim.
      expect(t.description).toBe(`ghost-exam ${t.name} tool`);
      expect(t.inputSchema).toEqual({ type: "object", properties: {} });
    }
  });

  it("R4.5 fails closed when listTools is missing a tool", () => {
    const six = sevenTools.filter((t) => t.name !== "submit");
    expect(() => buildDynamicToolNamespace(six)).toThrow(/missing \[submit\]/);
  });

  it("R4.5 fails closed when listTools carries an extra or operator tool", () => {
    const withExtra = [
      ...sevenTools,
      { name: "list_tasks", description: "operator", inputSchema: {} },
    ];
    expect(() => buildDynamicToolNamespace(withExtra)).toThrow(
      /unexpected \[list_tasks\]/,
    );
  });

  it("R4.5 fails closed on a duplicate tool", () => {
    const dup = [...sevenTools, sevenTools[0]!];
    expect(() => buildDynamicToolNamespace(dup)).toThrow(/twice/);
  });
});

describe("initialize / thread.start / turn.start params", () => {
  it("R4.2 initialize sets clientInfo and experimentalApi", () => {
    expect(CODEX_INITIALIZE_PARAMS.clientInfo.name).toBe("ghost-exam");
    expect(CODEX_INITIALIZE_PARAMS.capabilities.experimentalApi).toBe(true);
  });

  it("R4.2 thread/start pins ephemeral, read-only, approval never, and the namespace", () => {
    const ns = buildDynamicToolNamespace(sevenTools);
    const params = buildThreadStartParams("gpt-5-codex", "/tmp/ws", ns);
    expect(params.model).toBe("gpt-5-codex");
    expect(params.cwd).toBe("/tmp/ws");
    expect(params.ephemeral).toBe(true);
    expect(params.sandbox).toBe("read-only");
    expect(params.approvalPolicy).toBe("never");
    expect(params.dynamicTools).toEqual([ns]);
  });

  it("R4.2 thread/start requires a model and a cwd", () => {
    const ns = buildDynamicToolNamespace(sevenTools);
    expect(() => buildThreadStartParams("", "/tmp/ws", ns)).toThrow(/model/i);
    expect(() => buildThreadStartParams("m", "", ns)).toThrow(/cwd/i);
  });

  it("R3 turn/start carries the examinee prompt verbatim with empty text_elements", () => {
    const items = buildTurnStartItems("the identical examinee prompt");
    expect(items).toEqual([
      { type: "text", text: "the identical examinee prompt", text_elements: [] },
    ]);
    expect(() => buildTurnStartItems("")).toThrow(/examinee prompt/i);
  });
});

describe("decideToolCall (fail-closed tool boundary)", () => {
  it("R7.1 forwards exactly the seven ghost_exam tools", () => {
    for (const name of EXAMINEE_TOOL_NAMES) {
      const d = decideToolCall({ namespace: "ghost_exam", name, arguments: { a: 1 } });
      expect(d.kind).toBe("forward");
      if (d.kind === "forward") {
        expect(d.toolName).toBe(name);
        expect(d.arguments).toEqual({ a: 1 });
        expect(d.audit).toEqual({
          qualifiedName: `ghost_exam/${name}`,
          server: GHOST_EXAM_SERVER,
          leaf: name,
        });
      }
    }
  });

  it("R7.1 rejects a foreign namespace tool whose leaf is `type`", () => {
    const d = decideToolCall({ namespace: "other", name: "type" });
    expect(d.kind).toBe("reject");
    expect(d.audit.server).toBe("other");
    expect(d.audit.qualifiedName).toBe("other/type");
  });

  it("R7.1 rejects a built-in (no namespace) tool", () => {
    const d = decideToolCall({ name: "shell" });
    expect(d.kind).toBe("reject");
    expect(d.audit.server).toBeNull();
    expect(d.audit.leaf).toBe("shell");
  });

  it("R7.1 rejects the operator list_tasks tool even under the ghost_exam namespace", () => {
    const d = decideToolCall({ namespace: "ghost_exam", name: "list_tasks" });
    expect(d.kind).toBe("reject");
    if (d.kind === "reject") {
      expect(d.reason).toMatch(/not one of the seven/);
    }
  });

  it("R7.1 rejects a nameless tool call", () => {
    const d = decideToolCall({ namespace: "ghost_exam" });
    expect(d.kind).toBe("reject");
  });

  it("R7.1 the audit over a mixed run counts only non-ghost-exam calls", () => {
    const decisions = [
      decideToolCall({ namespace: "ghost_exam", name: "look" }),
      decideToolCall({ namespace: "ghost_exam", name: "type" }),
      decideToolCall({ namespace: "other", name: "type" }),
      decideToolCall({ name: "shell" }),
    ];
    const audit = auditTools({
      calls: decisions.map((d) => d.audit),
      parsed: true,
    });
    expect(audit).toEqual({ audited: true, nonGhostExamCalls: 2 });
  });
});

describe("tool-call response shaping", () => {
  it("R9 returns the actual content verbatim with success from isError", () => {
    expect(toToolCallResponse("SCREEN TEXT", false)).toEqual({
      contentItems: [{ type: "inputText", text: "SCREEN TEXT" }],
      success: true,
    });
    expect(toToolCallResponse("boom", true)).toEqual({
      contentItems: [{ type: "inputText", text: "boom" }],
      success: false,
    });
  });

  it("R9 extracts text from an MCP callTool result and its isError flag", () => {
    expect(
      extractCallToolText({
        content: [
          { type: "text", text: "line 1" },
          { type: "text", text: "line 2" },
        ],
        isError: false,
      }),
    ).toEqual({ text: "line 1\nline 2", isError: false });
    expect(extractCallToolText({ isError: true, content: [] })).toEqual({
      text: "",
      isError: true,
    });
    expect(extractCallToolText(null)).toEqual({ text: "", isError: true });
  });
});
