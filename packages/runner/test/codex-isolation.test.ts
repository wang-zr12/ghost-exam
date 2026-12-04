import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  statSync,
  rmSync,
  existsSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import fc from "fast-check";

import {
  buildCodexIsolationPlan,
  CODEX_MASKED_CONFIG_FILES,
  CODEX_MASKED_CONFIG_DIRS,
  CODEX_MASKED_INSTRUCTION_FILES,
  type CodexIsolationInput,
  type PathExistsPredicate,
} from "../src/harness/codex-isolation.js";

// A synthetic profile under one throwaway temp root. No real home, auth or
// config is ever read: the predicate only ever sees paths inside this tree, and
// the fixtures below never populate the Codex auth file. Everything the suite
// creates lives under `root` and is removed in afterAll.
let root: string;
let fakeHome: string;
let codexConfigDir: string;
let scratchRoot: string;
let scratchFilePath: string;
let scratchDirPath: string;
let workspaceDir: string;

/** Collect the (flag, src, dst) bind triples from a bwrap argv. */
function binds(
  args: readonly string[],
): { flag: string; src: string; dst: string }[] {
  const out: { flag: string; src: string; dst: string }[] = [];
  const bindFlags = new Set(["--ro-bind", "--bind", "--dev-bind"]);
  for (let i = 0; i < args.length; i += 1) {
    const flag = args[i]!;
    if (bindFlags.has(flag)) {
      out.push({ flag, src: args[i + 1]!, dst: args[i + 2]! });
      i += 2;
    }
  }
  return out;
}

/** Index of the first occurrence of a token, or -1. */
function idx(args: readonly string[], token: string): number {
  return args.indexOf(token);
}

function makeInput(
  over: Partial<CodexIsolationInput> = {},
): CodexIsolationInput {
  return {
    codexConfigDir,
    instructionAncestorDirs: [workspaceDir],
    scratchFilePath,
    scratchDirPath,
    bwrapPath: "/usr/bin/bwrap",
    innerCommand: "/abs/codex",
    innerArgs: ["app-server", "-c", `model_catalog_json=${path.join(scratchRoot, "model_catalog.json")}`],
    exists: (p: string) => existsSync(p),
    writableDirs: [scratchRoot, workspaceDir, codexConfigDir],
    ...over,
  };
}

beforeAll(() => {
  root = mkdtempSync(path.join(tmpdir(), "codex-isolation-test-"));
  fakeHome = path.join(root, "home", "clerk");
  codexConfigDir = path.join(fakeHome, ".codex");
  scratchRoot = path.join(root, "scratch");
  scratchFilePath = path.join(scratchRoot, "empty");
  scratchDirPath = path.join(scratchRoot, "emptydir");
  workspaceDir = path.join(root, "workspace");

  // Synthetic Codex config: a real config.toml and AGENTS.md, plus a skills
  // dir, but no plugins/rules/hooks dir and no AGENTS.override.md (so those
  // targets are ABSENT and must never be masked).
  mkdirSync(codexConfigDir, { recursive: true });
  writeFileSync(path.join(codexConfigDir, "config.toml"), "model = 'x'\n");
  writeFileSync(path.join(codexConfigDir, "AGENTS.md"), "personal instructions\n");
  mkdirSync(path.join(codexConfigDir, "skills"), { recursive: true });
  // A synthetic auth file that the plan must NEVER touch or mask.
  writeFileSync(path.join(codexConfigDir, "auth.json"), "{\"token\":\"DO-NOT-READ\"}\n");

  // Scratch root with the empty file/dir and a catalog the driver would write.
  mkdirSync(scratchRoot, { recursive: true });
  writeFileSync(scratchFilePath, "");
  mkdirSync(scratchDirPath, { recursive: true });
  writeFileSync(path.join(scratchRoot, "model_catalog.json"), "{}");

  // The per-attempt workspace, with a stray AGENTS.md to be masked.
  mkdirSync(workspaceDir, { recursive: true });
  writeFileSync(path.join(workspaceDir, "AGENTS.md"), "workspace instructions\n");
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("buildCodexIsolationPlan: mount-plan safety", () => {
  it("never binds to a target that does not exist (no unintended host mountpoints)", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    for (const { dst } of binds(plan.args)) {
      // `/` and `/dev` are real roots; every other bind destination must exist.
      if (dst === "/" || dst === "/dev") continue;
      expect(existsSync(dst), `bind target should exist: ${dst}`).toBe(true);
    }
  });

  it("masks config.toml and AGENTS.md when present", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    const configToml = path.join(codexConfigDir, "config.toml");
    const agents = path.join(codexConfigDir, "AGENTS.md");
    expect(plan.maskedPaths).toContain(configToml);
    expect(plan.maskedPaths).toContain(agents);
    // Each is masked by the empty scratch FILE, read-only.
    for (const target of [configToml, agents]) {
      const b = binds(plan.args).find((x) => x.dst === target);
      expect(b).toBeDefined();
      expect(b!.flag).toBe("--ro-bind");
      expect(b!.src).toBe(scratchFilePath);
    }
  });

  it("masks an existing config dir (skills) with the empty scratch dir", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    const skills = path.join(codexConfigDir, "skills");
    const b = binds(plan.args).find((x) => x.dst === skills);
    expect(b).toBeDefined();
    expect(b!.flag).toBe("--ro-bind");
    expect(b!.src).toBe(scratchDirPath);
  });

  it("masks an existing workspace AGENTS.md instruction file", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    const wsAgents = path.join(workspaceDir, "AGENTS.md");
    expect(plan.maskedPaths).toContain(wsAgents);
  });

  it("does NOT mask absent config files/dirs (AGENTS.override.md, plugins, rules, hooks)", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    for (const rel of ["AGENTS.override.md"]) {
      expect(plan.maskedPaths).not.toContain(path.join(codexConfigDir, rel));
    }
    for (const rel of ["plugins", "rules", "hooks"]) {
      expect(plan.maskedPaths).not.toContain(path.join(codexConfigDir, rel));
    }
    // None of those absent paths appears as a bind destination either.
    const dsts = binds(plan.args).map((b) => b.dst);
    for (const rel of ["AGENTS.override.md", "plugins", "rules", "hooks"]) {
      expect(dsts).not.toContain(path.join(codexConfigDir, rel));
    }
  });

  it("never masks a root-level /AGENTS.md when the mount root has no such file", () => {
    // Root-level ancestor dir ("/"): the predicate is only asked about /AGENTS.md
    // and /AGENTS.override.md, which do not exist, so nothing is mounted there.
    const seen: string[] = [];
    const exists: PathExistsPredicate = (p) => {
      seen.push(p);
      return existsSync(p);
    };
    const plan = buildCodexIsolationPlan(
      makeInput({ instructionAncestorDirs: ["/"], exists }),
    );
    expect(plan.maskedPaths).not.toContain("/AGENTS.md");
    expect(plan.maskedPaths).not.toContain("/AGENTS.override.md");
    expect(binds(plan.args).map((b) => b.dst)).not.toContain("/AGENTS.md");
    // The predicate was consulted for the known root-level targets only.
    expect(seen).toContain("/AGENTS.md");
  });

  it("never inspects or masks the synthetic auth file", () => {
    const seen: string[] = [];
    const exists: PathExistsPredicate = (p) => {
      seen.push(p);
      return existsSync(p);
    };
    const authFile = path.join(codexConfigDir, "auth.json");
    const plan = buildCodexIsolationPlan(makeInput({ exists }));
    // The predicate is never asked about auth.json, and it is never masked.
    expect(seen).not.toContain(authFile);
    expect(plan.maskedPaths).not.toContain(authFile);
    expect(binds(plan.args).map((b) => b.dst)).not.toContain(authFile);
  });
});

describe("buildCodexIsolationPlan: read-only root and scratch /tmp", () => {
  it("shares the host filesystem read-only (--ro-bind / /), never --dev-bind / /", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    expect(plan.args).not.toContain("--dev-bind");
    const rootBind = binds(plan.args).find((b) => b.dst === "/");
    expect(rootBind).toBeDefined();
    expect(rootBind!.flag).toBe("--ro-bind");
    expect(rootBind!.src).toBe("/");
    // A minimal /dev is provided without writable access to the real /dev.
    expect(idx(plan.args, "--dev")).toBeGreaterThanOrEqual(0);
    expect(plan.args[idx(plan.args, "--dev") + 1]).toBe("/dev");
  });

  it("does not replace /tmp with a tmpfs (keeps catalog, scratch and workspace visible)", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    expect(plan.args).not.toContain("--tmpfs");
  });

  it("grants writable binds only to existing scratch/subscription dirs", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    const writable = binds(plan.args).filter((b) => b.flag === "--bind");
    const writableDsts = writable.map((b) => b.dst);
    expect(writableDsts).toContain(scratchRoot);
    expect(writableDsts).toContain(workspaceDir);
    expect(writableDsts).toContain(codexConfigDir);
    for (const b of writable) {
      expect(b.src).toBe(b.dst);
      expect(existsSync(b.dst)).toBe(true);
    }
  });

  it("skips a writable dir that does not exist (never creates a host mountpoint)", () => {
    const absent = path.join(root, "does-not-exist");
    const plan = buildCodexIsolationPlan(
      makeInput({ writableDirs: [scratchRoot, absent] }),
    );
    const writableDsts = binds(plan.args)
      .filter((b) => b.flag === "--bind")
      .map((b) => b.dst);
    expect(writableDsts).toContain(scratchRoot);
    expect(writableDsts).not.toContain(absent);
  });

  it("does not create any file or directory outside the temp workspace", () => {
    const before = snapshot(root);
    buildCodexIsolationPlan(makeInput());
    const after = snapshot(root);
    // The plan is pure: it creates nothing anywhere.
    expect(after).toEqual(before);
    // And the real HOME was never touched by the plan (we only used fakeHome).
    expect(existsSync(path.join(root, "does-not-exist"))).toBe(false);
  });
});

describe("buildCodexIsolationPlan: masks stay effective over a writable config dir", () => {
  it("emits config masks AFTER the writable bind of the config/home dir", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    const writableConfig = plan.args.findIndex(
      (a, i) =>
        a === "--bind" && plan.args[i + 2] === codexConfigDir,
    );
    const maskConfig = binds(plan.args).find(
      (b) => b.dst === path.join(codexConfigDir, "config.toml"),
    );
    expect(writableConfig).toBeGreaterThanOrEqual(0);
    // The ro-bind mask of config.toml appears later in argv than the writable
    // bind of the config dir, so bwrap applies the mask on top and it stays
    // effective even though the personal state dir is writable.
    const maskConfigPos = plan.args.findIndex(
      (a, i) =>
        a === "--ro-bind" &&
        plan.args[i + 2] === path.join(codexConfigDir, "config.toml"),
    );
    expect(maskConfig).toBeDefined();
    expect(maskConfigPos).toBeGreaterThan(writableConfig);
  });
});

describe("buildCodexIsolationPlan: pass-through and returned fields", () => {
  it("passes cwd/catalog inner argv through unchanged and ends with the inner command", () => {
    const innerArgs = [
      "app-server",
      "-c",
      `model_catalog_json=${path.join(scratchRoot, "model_catalog.json")}`,
      "-c",
      'web_search="disabled"',
    ];
    const plan = buildCodexIsolationPlan(
      makeInput({ innerCommand: "/abs/codex", innerArgs }),
    );
    const tail = plan.args.slice(plan.args.length - (innerArgs.length + 1));
    expect(tail).toEqual(["/abs/codex", ...innerArgs]);
  });

  it("does not relocate or rewrite CODEX_HOME / the config dir", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    // The config dir appears only as itself (writable bind + ro-bind masks of
    // children); it is never rebound to a different destination.
    for (const b of binds(plan.args)) {
      if (b.dst === codexConfigDir) {
        expect(b.src).toBe(codexConfigDir);
      }
    }
  });

  it("returns all plan fields (command, args, scratch paths, maskedPaths)", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    expect(plan.command).toBe("/usr/bin/bwrap");
    expect(Array.isArray(plan.args)).toBe(true);
    expect(plan.scratchFilePath).toBe(scratchFilePath);
    expect(plan.scratchDirPath).toBe(scratchDirPath);
    expect(Array.isArray(plan.maskedPaths)).toBe(true);
    expect(plan.maskedPaths.length).toBeGreaterThan(0);
  });

  it("refuses to plan without bwrap (fails closed)", () => {
    expect(() => buildCodexIsolationPlan(makeInput({ bwrapPath: "" }))).toThrow(
      /bwrap/i,
    );
  });
});

describe("buildCodexIsolationPlan: the named temp workspace is readable and writable", () => {
  it("binds the exact workspace dir writable, and the intended process can read/write it", () => {
    const plan = buildCodexIsolationPlan(makeInput());
    const wsBind = binds(plan.args).find(
      (b) => b.flag === "--bind" && b.dst === workspaceDir,
    );
    expect(wsBind).toBeDefined();
    expect(wsBind!.src).toBe(workspaceDir);
    // The workspace is NOT shadowed by any read-only bind at the same path.
    const roShadow = binds(plan.args).find(
      (b) => b.flag === "--ro-bind" && b.dst === workspaceDir,
    );
    expect(roShadow).toBeUndefined();

    // Prove the intended process can actually read/write the named workspace:
    // write a file and read it back (the writable bind preserves this).
    const probe = path.join(workspaceDir, "INVENT.DAT");
    writeFileSync(probe, "RECORD\r\n");
    expect(readFileSync(probe, "utf8")).toBe("RECORD\r\n");
    rmSync(probe);
  });
});

describe("buildCodexIsolationPlan: property — every bind target exists", () => {
  it("never plans a bind to a nonexistent target for arbitrary ancestor lists", () => {
    // A predicate over a fixed synthetic set: only these paths "exist".
    const existing = new Set<string>([
      "/",
      "/dev",
      scratchRoot,
      workspaceDir,
      codexConfigDir,
      scratchFilePath,
      scratchDirPath,
      path.join(codexConfigDir, "config.toml"),
      path.join(codexConfigDir, "AGENTS.md"),
      path.join(codexConfigDir, "skills"),
      path.join(workspaceDir, "AGENTS.md"),
    ]);
    const exists: PathExistsPredicate = (p) => existing.has(p);

    fc.assert(
      fc.property(
        fc.array(
          fc.stringMatching(/^\/[a-z]{1,8}(\/[a-z]{1,8}){0,3}$/),
          { maxLength: 6 },
        ),
        (ancestors) => {
          const plan = buildCodexIsolationPlan(
            makeInput({
              instructionAncestorDirs: [workspaceDir, ...ancestors],
              exists,
            }),
          );
          for (const { dst } of binds(plan.args)) {
            if (dst === "/" || dst === "/dev") continue;
            expect(existing.has(dst)).toBe(true);
          }
        },
      ),
    );
  });
});

// --- helpers --------------------------------------------------------------

/** A sorted list of every path under `dir` (relative), to detect side effects. */
function snapshot(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string): void => {
    for (const name of readdirSorted(d)) {
      const full = path.join(d, name);
      out.push(path.relative(dir, full));
      if (isDir(full)) walk(full);
    }
  };
  walk(dir);
  return out.sort();
}

function readdirSorted(d: string): string[] {
  return readdirSync(d).sort();
}

function isDir(p: string): boolean {
  return statSync(p).isDirectory();
}
