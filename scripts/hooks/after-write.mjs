#!/usr/bin/env node
// PostToolUse (write) hook: maps the changed path to a targeted check and runs it.
//
// It reads the hook event JSON from stdin, finds the written path, picks the
// matching npm script, and runs it. Scripts that do not exist yet are skipped
// with a note so the hook never fails a session before the tooling is built.

import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function readEvent() {
  try {
    const raw = readFileSync(0, "utf8");
    return raw.trim() ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

/** Map a repo-relative path to the npm scripts it should trigger. */
function checksFor(rel) {
  const checks = [];
  const add = (c) => {
    if (!checks.find((x) => x.label === c.label)) checks.push(c);
  };
  if (/^packages\/fat12\//.test(rel)) {
    add({ label: "fat12 property tests", script: "test:fat12:property" });
  }
  if (/^apps-1991\//.test(rel)) {
    add({ label: "rebuild disks", script: "build:disks" });
    add({ label: "exam:prove", script: "exam:prove" });
  }
  if (/^exam\/v1\//.test(rel) || /graders?/.test(rel)) {
    add({ label: "exam:prove", script: "exam:prove" });
  }
  if (/^packages\/contracts\//.test(rel)) {
    add({ label: "typecheck all", script: "typecheck" });
  }
  return checks;
}

function hasScript(repoRoot, name) {
  const pkgPath = resolve(repoRoot, "package.json");
  if (!existsSync(pkgPath)) return false;
  try {
    const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
    return Boolean(pkg.scripts && pkg.scripts[name]);
  } catch {
    return false;
  }
}

function toRel(p, repoRoot) {
  if (!p) return "";
  const abs = resolve(repoRoot, String(p));
  const root = resolve(repoRoot);
  return abs.startsWith(root + "/") ? abs.slice(root.length + 1).split("\\").join("/") : String(p);
}

function main() {
  const event = readEvent();
  const repoRoot = event.cwd || process.cwd();
  const input = event.tool_input || {};
  const rel = toRel(input.path ?? input.file ?? input.filePath, repoRoot);

  if (!rel) {
    process.stdout.write("after-write: no path in event; nothing to check.\n");
    process.exit(0);
  }

  const checks = checksFor(rel);
  if (!checks.length) {
    process.stdout.write(`after-write: ${rel} has no targeted check.\n`);
    process.exit(0);
  }

  const out = [`after-write: ${rel}`];
  for (const c of checks) {
    if (!hasScript(repoRoot, c.script)) {
      out.push(`  skip ${c.label} (npm script '${c.script}' not defined yet).`);
      continue;
    }
    try {
      execSync(`npm run ${c.script} --silent`, { cwd: repoRoot, encoding: "utf8", stdio: "pipe" });
      out.push(`  ok   ${c.label}`);
    } catch (e) {
      out.push(`  FAIL ${c.label}`);
      const tail = String(e.stdout || e.stderr || e.message || "").split("\n").slice(-8).join("\n");
      if (tail.trim()) out.push(tail);
    }
  }
  process.stdout.write(out.join("\n") + "\n");
  process.exit(0);
}

main();
