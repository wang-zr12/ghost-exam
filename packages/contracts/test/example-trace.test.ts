import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { MomentType } from "../src/trace.js";
import { Trace, decodeTrace } from "../src/jsonl.js";

// The shipped fixture (R13.1): one header, one or more steps, one end, as JSONL.
// It is read from disk here so the test proves the committed bytes are valid
// against the actual exported schemas, not a value built in the test.
const fixturePath = fileURLToPath(
  new URL("../fixtures/example-trace.jsonl", import.meta.url),
);
const fixtureText = readFileSync(fixturePath, "utf8");

describe("Example trace fixture (R13)", () => {
  it("R13.2 decodes the fixture into a schema-valid Trace", () => {
    // decodeTrace validates each line against TraceHeader/TraceStep/TraceEnd, so
    // a successful decode proves R13.2 against the real exported schemas.
    const trace = decodeTrace(fixtureText);
    expect(() => Trace.parse(trace)).not.toThrow();
    expect(trace.header.kind).toBe("header");
    expect(trace.steps.length).toBeGreaterThanOrEqual(1);
    expect(trace.end.kind).toBe("end");
  });

  it("R13.1 ships one header line, one or more step lines, and one end line", () => {
    const lines = fixtureText.split("\n").filter((l) => l.length > 0);
    expect(lines.length).toBeGreaterThanOrEqual(3);
    expect(JSON.parse(lines[0]).kind).toBe("header");
    expect(JSON.parse(lines[lines.length - 1]).kind).toBe("end");
    const middle = lines.slice(1, -1);
    expect(middle.length).toBeGreaterThanOrEqual(1);
    for (const line of middle) {
      expect(JSON.parse(line).kind).toBe("step");
    }
  });

  it("R13.3 is explicitly synthetic and carries no secret value", () => {
    const trace = decodeTrace(fixtureText);
    // The fixture labels itself SYNTHETIC in human-facing fields so no reader
    // mistakes it for a recorded attempt.
    expect(trace.header.runId).toMatch(/SYNTHETIC/);
    expect(trace.header.candidate.label).toMatch(/SYNTHETIC/i);
    // Hashes are placeholders, not real digests.
    expect(trace.header.taskSha256).toBe("0".repeat(64));
    expect(trace.header.snapshotSha256).toBe("1".repeat(64));
    // No API-key or token-shaped strings anywhere in the bytes.
    expect(fixtureText).not.toMatch(/sk-[A-Za-z0-9]/);
    expect(fixtureText).not.toMatch(/ANTHROPIC_API_KEY|OPENAI_API_KEY/i);
  });

  it("R13.4 exercises every moments type and a non-no-claim verdict.agreement", () => {
    const trace = decodeTrace(fixtureText);
    const present = new Set(trace.end.moments.map((m) => m.type));
    for (const type of MomentType.options) {
      expect(present, `moment type ${type} must appear`).toContain(type);
    }
    expect(present.size).toBe(MomentType.options.length);
    expect(trace.end.verdict.agreement).not.toBe("no-claim");
    // The fixture uses an overclaim: claimed done, the disk disagreed.
    expect(trace.end.verdict.agreement).toBe("overclaim");
  });
});

// R13.5: Codex hands this fixture to Claude as the known-valid Trace for design
// of the Verdict screen and replay. It is design handoff evidence only and is
// never written under runs/. JSONL carries no comments, so that note lives in
// fixtures/README.md next to the fixture.
