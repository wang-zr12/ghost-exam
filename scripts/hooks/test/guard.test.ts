import { describe, it, expect } from "vitest";
// The guard is an .mjs module; import its pure evaluator.
import { evaluate } from "../guard.mjs";

const REPO = "/repo";

/** Context where `origin` is a local path remote and the lock does not exist. */
const ctx = {
  repoRoot: REPO,
  lockExists: false,
  lockedPaths: new Set<string>(),
  localRemotes: new Set<string>(["origin"]),
};

function shell(command: string) {
  return { tool_name: "execute_bash", tool_input: { command }, cwd: REPO };
}
function read(path: string) {
  return { tool_name: "read_file", tool_input: { path }, cwd: REPO };
}
function write(path: string) {
  return { tool_name: "fs_write", tool_input: { path }, cwd: REPO };
}

describe("guard: blocked shell — git/gh/npm/hf", () => {
  it("blocks git push to a non-local remote", () => {
    const r = evaluate(shell("git push https://github.com/me/repo.git main"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks git push --force", () => {
    const r = evaluate(shell("git push --force origin main"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks git remote add", () => {
    const r = evaluate(shell("git remote add upstream https://github.com/x/y.git"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks gh repo commands", () => {
    const r = evaluate(shell("gh repo create ghost-exam --public"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks gh api with a mutating method", () => {
    const r = evaluate(shell("gh api -X POST repos/x/y/issues"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks npm publish", () => {
    const r = evaluate(shell("npm publish --access public"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks Hugging Face upload", () => {
    const r = evaluate(shell("huggingface-cli upload my/model ./out"), ctx);
    expect(r.allow).toBe(false);
  });
});

describe("guard: blocked .env access", () => {
  it("blocks reading .env via the read tool", () => {
    const r = evaluate(read(".env"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks printing .env via shell", () => {
    const r = evaluate(shell("cat .env"), ctx);
    expect(r.allow).toBe(false);
  });

  it("allows reading .env.example", () => {
    const r = evaluate(read(".env.example"), ctx);
    expect(r.allow).toBe(true);
  });
});

describe("guard: blocked pre-work note reads", () => {
  it("blocks reading research/kiroween-2026-topics.md via the read tool", () => {
    const r = evaluate(read("research/kiroween-2026-topics.md"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks grep -r foo research/", () => {
    const r = evaluate(shell("grep -r foo research/"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks cat KIROWEEN_2026_GUIDE.md", () => {
    const r = evaluate(shell("cat KIROWEEN_2026_GUIDE.md"), ctx);
    expect(r.allow).toBe(false);
  });

  it("blocks reading KIROWEEN_2026_GUIDE.md via the read tool", () => {
    const r = evaluate(read("KIROWEEN_2026_GUIDE.md"), ctx);
    expect(r.allow).toBe(false);
  });
});

describe("guard: blocked runs/ and frozen writes", () => {
  it("blocks writing under runs/ other than index.json", () => {
    const r = evaluate(write("runs/openai/t1/abc.jsonl"), ctx);
    expect(r.allow).toBe(false);
  });

  it("allows writing runs/index.json", () => {
    const r = evaluate(write("runs/index.json"), ctx);
    expect(r.allow).toBe(true);
  });

  it("blocks writing a file frozen in the lock", () => {
    const frozenCtx = {
      ...ctx,
      lockExists: true,
      lockedPaths: new Set(["exam/v1/t1-receiving.yaml"]),
    };
    const r = evaluate(write("exam/v1/t1-receiving.yaml"), frozenCtx);
    expect(r.allow).toBe(false);
  });

  it("blocks writing outside the repository root", () => {
    const r = evaluate(
      { tool_name: "fs_write", tool_input: { path: "/etc/passwd" }, cwd: REPO },
      ctx,
    );
    expect(r.allow).toBe(false);
  });
});

describe("guard: allowed cases", () => {
  it("allows git status", () => {
    expect(evaluate(shell("git status"), ctx).allow).toBe(true);
  });

  it("allows npm test", () => {
    expect(evaluate(shell("npm test"), ctx).allow).toBe(true);
  });

  it("allows git push to a local-path remote (origin)", () => {
    expect(evaluate(shell("git push origin stream/a"), ctx).allow).toBe(true);
  });

  it("allows git push to a filesystem-path remote", () => {
    expect(evaluate(shell("git push /srv/mirror/ge.git main"), ctx).allow).toBe(true);
  });

  it("allows writing a normal source file", () => {
    expect(evaluate(write("packages/x/src/y.ts"), ctx).allow).toBe(true);
  });

  it("allows reading the spike reference file", () => {
    expect(evaluate(read("research/spike/revenant/spike.mjs"), ctx).allow).toBe(true);
  });

  it("allows reading research/overnight-findings.md", () => {
    expect(evaluate(read("research/overnight-findings.md"), ctx).allow).toBe(true);
  });

  it("allows a non-mutating gh api call", () => {
    expect(evaluate(shell("gh api repos/x/y"), ctx).allow).toBe(true);
  });
});
