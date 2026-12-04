import { describe, expect, it, vi } from "vitest";
import { main } from "../src/cli.js";
import { parseArgs } from "../src/argv.js";

// Capture stdout for a call to main.
async function runCli(argv: string[]): Promise<{ code: number; out: string }> {
  const chunks: string[] = [];
  const spy = vi.spyOn(process.stdout, "write").mockImplementation((s: string | Uint8Array) => {
    chunks.push(String(s));
    return true;
  });
  try {
    const code = await main(argv);
    return { code, out: chunks.join("") };
  } finally {
    spy.mockRestore();
  }
}

describe("cli surface (R1, slice)", () => {
  it("R1.1 top-level --help lists the subcommands", async () => {
    const { code, out } = await runCli(["--help"]);
    expect(code).toBe(0);
    for (const sub of ["pilot", "replay", "run", "index", "verify-lock"]) {
      expect(out).toContain(sub);
    }
  });

  it("R1.7 pilot --help prints flags and the concurrency default", async () => {
    const { out } = await runCli(["pilot", "--help"]);
    expect(out).toContain("--harness");
    expect(out).toContain("--model");
    expect(out).toContain("--tasks");
    expect(out).toContain("--runs");
    expect(out).toContain("--concurrency");
    expect(out).toContain("default 2");
  });

  it("R1.7 replay --help prints the usage and --speed", async () => {
    const { out } = await runCli(["replay", "--help"]);
    expect(out).toContain("replay");
    expect(out).toContain("--speed");
  });

  it("R1.7 index --help describes committed runs and pilot exclusion", async () => {
    const { code, out } = await runCli(["index", "--help"]);
    expect(code).toBe(0);
    expect(out).toContain("runs/index.json");
    expect(out).toContain("runs/pilot/");
    expect(out).toContain("git HEAD");
  });

  it("R1.6 a missing required flag throws an actionable RunnerError", async () => {
    await expect(main(["pilot", "--harness", "fake", "--model", "m", "--tasks", "t1"])).rejects.toThrow(
      /missing required flag --runs/,
    );
  });

  it("R1.6 an out-of-set --harness value throws with the allowed set", async () => {
    await expect(
      main(["pilot", "--harness", "cloude", "--model", "m", "--tasks", "t1", "--runs", "1"]),
    ).rejects.toThrow(/--harness must be one of/);
  });

  it("R1.1 an unknown subcommand throws", async () => {
    await expect(main(["frobnicate"])).rejects.toThrow(/unknown subcommand/);
  });

  it("R1.8 help strings are ASCII English", async () => {
    const { out } = await runCli(["--help"]);
    // eslint-disable-next-line no-control-regex
    expect(/^[\x00-\x7F]*$/.test(out)).toBe(true);
  });

  it("R1.5 argv parser splits flags, bools and positionals", () => {
    const parsed = parseArgs(["replay", "trace.jsonl", "--speed", "2"]);
    expect(parsed.positionals).toEqual(["replay", "trace.jsonl"]);
    expect(parsed.flags.get("speed")).toBe("2");
  });
});
