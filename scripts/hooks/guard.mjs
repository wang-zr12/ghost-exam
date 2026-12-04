#!/usr/bin/env node
// Integrity guard: a PreToolUse hook for shell, write and read tools.
//
// It reads the hook event JSON from stdin ({ tool_name, tool_input, ... }) and
// blocks forbidden actions by exiting non-zero with a one-line reason on stderr.
// On exit 0 the tool call proceeds.
//
// The decision logic lives in the pure `evaluate(event, ctx)` function so it can
// be unit tested without spawning a process.

import { readFileSync, existsSync, readdirSync } from "node:fs";
import { resolve, isAbsolute } from "node:path";
import { execSync } from "node:child_process";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// Pre-work notes that are always off-limits to read.
const BLOCKED_READ_FILE = "KIROWEEN_2026_GUIDE.md";

// Read-only reference files under research/ that stay readable (code never copied).
const RESEARCH_READ_ALLOW = [
  /^research\/overnight-findings\.md$/,
  /^research\/spike\/revenant\/[^/]+\.mjs$/,
  /^research\/spike\/revenant\/legacy\/.+/,
];

// Shell commands that can read a file (used to catch reads of research/ notes).
const READING_SHELL_CMDS = [
  "cat", "less", "more", "head", "tail",
  "grep", "egrep", "fgrep", "rg",
  "find", "cp", "ls", "nl", "od", "xxd", "strings", "sed", "awk", "tac",
];

// ---------------------------------------------------------------------------
// Helpers (pure)
// ---------------------------------------------------------------------------

/** Normalize a path to a repo-relative, forward-slash form. Returns null if absolute-outside is unknown. */
function toRepoRelative(p, repoRoot) {
  if (p === undefined || p === null) return null;
  let s = String(p).trim();
  if (s === "") return null;
  // Strip surrounding quotes a shell token might carry.
  s = s.replace(/^['"]|['"]$/g, "");
  const abs = isAbsolute(s) ? resolve(s) : resolve(repoRoot, s);
  const root = resolve(repoRoot);
  if (abs === root) return "";
  if (abs.startsWith(root + "/")) {
    return abs.slice(root.length + 1).split("\\").join("/");
  }
  // Outside the repo root.
  return { outside: true, abs };
}

/** Does a repo-relative path point at a protected research/guide note we must not read? */
function isBlockedNotePath(rel) {
  if (rel === null || typeof rel !== "string") return false;
  const norm = rel.replace(/^\.\//, "");
  if (norm === BLOCKED_READ_FILE) return true;
  if (norm.startsWith("research/")) {
    return !RESEARCH_READ_ALLOW.some((re) => re.test(norm));
  }
  return false;
}

/** Extract candidate path-like tokens from a shell command string. */
function shellTokens(cmd) {
  // Split on whitespace; keep tokens that look like paths or the guide name.
  return String(cmd)
    .split(/\s+/)
    .map((t) => t.replace(/^['"]|['"]$/g, ""))
    .filter(Boolean);
}

/** First word of a command (handles a leading path like /usr/bin/cat). */
function commandName(token) {
  const base = token.split("/").pop() || token;
  return base.toLowerCase();
}

/**
 * Evaluate a hook event.
 * @returns {{allow:true}|{allow:false, reason:string}}
 */
export function evaluate(event, ctx = {}) {
  const repoRoot = ctx.repoRoot ?? process.cwd();
  const lockExists = ctx.lockExists ?? false;
  const lockedPaths = ctx.lockedPaths ?? new Set();
  const localRemotes = ctx.localRemotes ?? new Set();

  const tool = event?.tool_name ?? "";
  const input = event?.tool_input ?? {};

  if (isShellTool(tool)) {
    return evaluateShell(String(input.command ?? ""), {
      repoRoot,
      lockExists,
      lockedPaths,
      localRemotes,
    });
  }
  if (isReadTool(tool)) {
    return evaluateRead(input, { repoRoot });
  }
  if (isWriteTool(tool)) {
    return evaluateWrite(input, { repoRoot, lockExists, lockedPaths });
  }
  return { allow: true };
}

function isShellTool(tool) {
  return /^(execute_bash|execute_pwsh|shell)$/i.test(tool) || /bash|shell|pwsh/i.test(tool);
}
function isReadTool(tool) {
  return /^(read_file|read|fs_read)$/i.test(tool);
}
function isWriteTool(tool) {
  return /^(fs_write|write|str_replace|fs_append|delete_file)$/i.test(tool);
}

// ---------------------------------------------------------------------------
// Read tool
// ---------------------------------------------------------------------------

function evaluateRead(input, ctx) {
  const p = input.path ?? input.file ?? input.filePath;
  const rel = toRepoRelative(p, ctx.repoRoot);
  const relStr = typeof rel === "string" ? rel : (rel && rel.abs) || String(p ?? "");

  if (/(^|\/)\.env(\.|$)/.test(relStr) && !/\.env\.example$/.test(relStr)) {
    return { allow: false, reason: "Blocked: reading .env is not allowed." };
  }
  if (typeof rel === "string" && isBlockedNotePath(rel)) {
    return { allow: false, reason: `Blocked: ${rel} is a pre-work note (research/ or the guide).` };
  }
  return { allow: true };
}

// ---------------------------------------------------------------------------
// Write tool
// ---------------------------------------------------------------------------

function evaluateWrite(input, ctx) {
  const p = input.path ?? input.file ?? input.filePath;
  const rel = toRepoRelative(p, ctx.repoRoot);

  if (rel && typeof rel === "object" && rel.outside) {
    return { allow: false, reason: `Blocked: writing outside the repository root (${rel.abs}).` };
  }
  if (typeof rel !== "string") {
    return { allow: true };
  }
  const norm = rel.replace(/^\.\//, "");

  // runs/ is append-only, except runs/index.json.
  if (norm === "runs" || norm.startsWith("runs/")) {
    if (norm !== "runs/index.json") {
      return { allow: false, reason: "Blocked: runs/ is append-only (only runs/index.json may be written)." };
    }
  }
  // Frozen files cannot be rewritten once the lock exists.
  if (ctx.lockExists && ctx.lockedPaths.has(norm)) {
    return { allow: false, reason: `Blocked: ${norm} is frozen in exam/v1.0.lock.json.` };
  }
  return { allow: true };
}

// ---------------------------------------------------------------------------
// Shell tool
// ---------------------------------------------------------------------------

function evaluateShell(cmd, ctx) {
  const lower = cmd.toLowerCase();

  // --- git ---
  if (/\bgit\b/.test(lower)) {
    if (/git\s+push\b/.test(lower)) {
      if (/--force\b|--force-with-lease\b|\s-f\b/.test(lower)) {
        return { allow: false, reason: "Blocked: git push --force." };
      }
      const remote = pushRemote(cmd);
      if (remote && !isLocalRemote(remote, ctx.localRemotes)) {
        return { allow: false, reason: `Blocked: git push to non-local remote '${remote}'.` };
      }
    }
    if (/git\s+remote\s+add\b/.test(lower)) {
      return { allow: false, reason: "Blocked: git remote add." };
    }
  }

  // --- gh ---
  if (/\bgh\s+repo\b/.test(lower)) {
    return { allow: false, reason: "Blocked: gh repo command." };
  }
  if (/\bgh\s+api\b/.test(lower)) {
    if (/(-x|--method)\s*(post|put|patch|delete)\b/i.test(cmd) || /\bgh\s+api\b.*--method/i.test(cmd)) {
      return { allow: false, reason: "Blocked: gh api with a mutating method." };
    }
  }

  // --- npm publish ---
  if (/\bnpm\s+publish\b/.test(lower)) {
    return { allow: false, reason: "Blocked: npm publish." };
  }

  // --- Hugging Face uploads ---
  if (/\bhuggingface-cli\s+upload\b/.test(lower) || /\bhf\s+upload\b/.test(lower) ||
      /\bhuggingface_hub\b.*upload/.test(lower) || /\bhf_transfer\b/.test(lower)) {
    return { allow: false, reason: "Blocked: Hugging Face upload." };
  }

  // --- .env reads/prints ---
  const tokens = shellTokens(cmd);
  for (const t of tokens) {
    const base = t.split("/").pop() || t;
    if (/^\.env($|\.)/.test(base) && base !== ".env.example") {
      return { allow: false, reason: "Blocked: a shell command reads or prints .env." };
    }
  }

  // --- reading pre-work notes via a shell reader ---
  const usesReader = tokens.some((t) => READING_SHELL_CMDS.includes(commandName(t)));
  if (usesReader) {
    for (const t of tokens) {
      if (t.startsWith("-")) continue;
      if (READING_SHELL_CMDS.includes(commandName(t))) continue;
      const bare = t.replace(/^['"]|['"]$/g, "").replace(/^\.\//, "").replace(/\/$/, "");
      if (bare === "research" || bare.startsWith("research/") || bare === BLOCKED_READ_FILE) {
        if (!isResearchAllow(bare)) {
          return { allow: false, reason: `Blocked: a shell command reads the pre-work note '${bare}'.` };
        }
      }
    }
  }

  return { allow: true };
}

function isResearchAllow(bare) {
  const norm = bare.replace(/\/$/, "");
  return RESEARCH_READ_ALLOW.some((re) => re.test(norm));
}

/** Parse the remote from `git push [opts] <remote> [refspec]`. Returns null if none given. */
function pushRemote(cmd) {
  const tokens = shellTokens(cmd);
  const gi = tokens.findIndex((t) => commandName(t) === "git");
  if (gi === -1) return null;
  const pi = tokens.findIndex((t, i) => i > gi && t === "push");
  if (pi === -1) return null;
  for (let i = pi + 1; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.startsWith("-")) continue; // skip flags
    return t;
  }
  return null;
}

/** A remote is local if it is a filesystem path or a configured local remote name. */
function isLocalRemote(remote, localRemotes) {
  if (localRemotes.has(remote)) return true;
  // A path-like remote (absolute, relative, or file://) is local.
  if (remote.startsWith("/") || remote.startsWith("./") || remote.startsWith("../") ||
      remote.startsWith("file://") || /^[a-zA-Z]:[\\/]/.test(remote)) {
    return true;
  }
  // A URL or scp-style host is non-local.
  if (/^[a-z]+:\/\//i.test(remote) || /^[^/]+@[^/]+:/.test(remote) || /^(https?|ssh|git):/i.test(remote)) {
    return false;
  }
  // A bare remote name (e.g. "origin"): resolve against configured local remotes.
  return false;
}

// ---------------------------------------------------------------------------
// Context loading (impure, only used by the CLI entry point)
// ---------------------------------------------------------------------------

/**
 * Load the guard's decision context from a repo root: whether the lock exists,
 * which repo-relative paths it freezes, and which git remotes are local. Pure
 * `evaluate` consumes this. Exported so tests can build a context from a
 * temporary repo and exercise the real lock-resolution path end to end.
 */
export function loadContext(repoRoot) {
  const lockPath = resolve(repoRoot, "exam/v1.0.lock.json");
  const lockExists = existsSync(lockPath);
  const lockedPaths = new Set();
  if (lockExists) {
    try {
      const data = JSON.parse(readFileSync(lockPath, "utf8"));
      for (const key of collectLockPaths(data, repoRoot)) lockedPaths.add(key);
    } catch {
      // A malformed lock blocks nothing extra; the lock's existence is still respected elsewhere.
    }
  }
  const localRemotes = loadLocalRemotes(repoRoot);
  return { repoRoot, lockExists, lockedPaths, localRemotes };
}

/** The directory holding frozen exam task YAML files, relative to the repo root. */
const EXAM_TASK_DIR = "exam/v1";

/**
 * Resolve a lock entry's `taskId` (e.g. "t1") to its frozen YAML path under
 * exam/v1, honoring the `<taskId>-<slug>.yaml` convention (e.g.
 * "exam/v1/t1-receiving.yaml"). The real LockFile contract carries no `path`
 * field, so the frozen file is discovered on disk by matching the id prefix.
 * Returns a repo-relative path, or null when no matching file is present.
 */
function taskIdToLockedPath(taskId, repoRoot) {
  if (typeof taskId !== "string" || !/^t\d+$/.test(taskId)) return null;
  const dir = resolve(repoRoot, EXAM_TASK_DIR);
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return null;
  }
  const re = new RegExp(`^${taskId}-[^/]+\\.yaml$`);
  const match = entries.find((name) => re.test(name));
  return match ? `${EXAM_TASK_DIR}/${match}` : null;
}

/**
 * Collect repo-relative file paths that the lock file freezes. Handles both the
 * real LockFile contract (entries carry a `taskId`, resolved to the on-disk
 * `<taskId>-<slug>.yaml` under exam/v1) and legacy entries that name an explicit
 * `path`/`file`. The append-only per-task freeze workflow is preserved: each
 * entry is resolved independently, so a frozen t1 is protected while t2 stays
 * writable.
 */
function collectLockPaths(data, repoRoot) {
  const out = [];
  const walk = (node) => {
    if (!node || typeof node !== "object") return;
    if (Array.isArray(node)) {
      for (const v of node) walk(v);
      return;
    }
    for (const [k, v] of Object.entries(node)) {
      if ((k === "path" || k === "file") && typeof v === "string") {
        out.push(v.replace(/^\.\//, ""));
      } else if (k === "taskId" && typeof v === "string") {
        const resolved = taskIdToLockedPath(v, repoRoot);
        if (resolved !== null) out.push(resolved);
      } else {
        walk(v);
      }
    }
  };
  walk(data);
  return out;
}

/** Read `git remote -v` to find remotes whose URL is a local filesystem path. */
function loadLocalRemotes(repoRoot) {
  const set = new Set();
  try {
    const out = execSync("git remote -v", {
      cwd: repoRoot,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    for (const line of out.split("\n")) {
      const m = line.match(/^(\S+)\s+(\S+)\s+\((fetch|push)\)/);
      if (!m) continue;
      const [, name, url] = m;
      if (url.startsWith("/") || url.startsWith("./") || url.startsWith("../") ||
          url.startsWith("file://") || /^[a-zA-Z]:[\\/]/.test(url)) {
        set.add(name);
      }
    }
  } catch {
    // No git or no remotes: nothing added.
  }
  return set;
}

// ---------------------------------------------------------------------------
// CLI entry point
// ---------------------------------------------------------------------------

function isMain() {
  return import.meta.url === `file://${process.argv[1]}`;
}

if (isMain()) {
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (c) => (raw += c));
  process.stdin.on("end", () => {
    let event = {};
    try {
      event = raw.trim() ? JSON.parse(raw) : {};
    } catch {
      // Unparseable event: do not block, but note it.
      process.stderr.write("guard: could not parse hook event JSON; allowing.\n");
      process.exit(0);
    }
    const repoRoot = event.cwd || process.cwd();
    const ctx = loadContext(repoRoot);
    const result = evaluate(event, ctx);
    if (result.allow) {
      process.exit(0);
    } else {
      process.stderr.write(result.reason + "\n");
      process.exit(2);
    }
  });
}
