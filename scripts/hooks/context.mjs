#!/usr/bin/env node
// SessionStart hook: prints a short orientation that Kiro loads into context.
//
// It reports the current branch, the working-tree status, whether the exam lock
// exists, and the unchecked tasks of the spec named in the user's prompt (if any).
// On exit 0 the stdout is added to the agent's context.

import { execSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

function readEvent() {
  try {
    const raw = readFileSync(0, "utf8");
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function sh(cmd, cwd) {
  try {
    return execSync(cmd, { cwd, encoding: "utf8" }).trim();
  } catch {
    return "";
  }
}

function findSpecName(repoRoot) {
  // The user prompt may name a spec; it is passed as USER_PROMPT for PromptSubmit,
  // but SessionStart has no prompt. Fall back to listing available specs.
  const prompt = process.env.USER_PROMPT || "";
  const specsDir = resolve(repoRoot, ".kiro/specs");
  if (!existsSync(specsDir)) return null;
  let specs = [];
  try {
    specs = readdirSync(specsDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return null;
  }
  const named = specs.find((s) => prompt.includes(s));
  return named ? [named] : specs;
}

function uncheckedTasks(repoRoot, spec) {
  const tasksPath = resolve(repoRoot, ".kiro/specs", spec, "tasks.md");
  if (!existsSync(tasksPath)) return [];
  const lines = readFileSync(tasksPath, "utf8").split(/\r?\n/);
  return lines
    .filter((l) => /^\s*-\s*\[\s\]\s+/.test(l))
    .map((l) => l.replace(/^\s*-\s*\[\s\]\s+/, "").trim());
}

function main() {
  const event = readEvent();
  const repoRoot = event.cwd || process.cwd();
  const out = [];

  const branch = sh("git rev-parse --abbrev-ref HEAD", repoRoot) || "(unknown)";
  out.push(`Branch: ${branch}`);

  const status = sh("git status --short", repoRoot);
  out.push("git status --short:");
  out.push(status ? status : "  (clean)");

  const lockExists = existsSync(resolve(repoRoot, "exam/v1.0.lock.json"));
  out.push(`exam/v1.0.lock.json: ${lockExists ? "present (tasks frozen)" : "absent (not frozen yet)"}`);

  const specs = findSpecName(repoRoot);
  if (specs && specs.length) {
    for (const spec of specs) {
      const todo = uncheckedTasks(repoRoot, spec);
      out.push(`Spec '${spec}' unchecked tasks: ${todo.length}`);
      for (const t of todo.slice(0, 20)) out.push(`  - [ ] ${t}`);
    }
  } else {
    out.push("No specs found under .kiro/specs.");
  }

  process.stdout.write(out.join("\n") + "\n");
  process.exit(0);
}

main();
