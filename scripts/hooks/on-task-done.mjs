#!/usr/bin/env node
// PostTaskExecution hook: runs the tests of the packages changed since HEAD and
// prints a short summary. A package with no test script, or no changes, is skipped.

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

function sh(cmd, cwd) {
  try {
    return execSync(cmd, { cwd, encoding: "utf8" });
  } catch (e) {
    return String(e.stdout || "");
  }
}

/** Packages (under packages/<name>) with at least one changed file since HEAD. */
function changedPackages(repoRoot) {
  const diff = sh("git diff --name-only HEAD", repoRoot) + "\n" + sh("git status --porcelain", repoRoot);
  const names = new Set();
  for (let line of diff.split("\n")) {
    line = line.replace(/^\s*[A-Z?]{1,2}\s+/, "").trim();
    const m = line.match(/^packages\/([^/]+)\//);
    if (m) names.add(m[1]);
  }
  return [...names];
}

function pkgHasTest(repoRoot, name) {
  const p = resolve(repoRoot, "packages", name, "package.json");
  if (!existsSync(p)) return false;
  try {
    const pkg = JSON.parse(readFileSync(p, "utf8"));
    return Boolean(pkg.scripts && pkg.scripts.test);
  } catch {
    return false;
  }
}

function main() {
  const event = readEvent();
  const repoRoot = event.cwd || process.cwd();
  const pkgs = changedPackages(repoRoot);

  if (!pkgs.length) {
    process.stdout.write("on-task-done: no changed packages since HEAD.\n");
    process.exit(0);
  }

  const out = [`on-task-done: changed packages: ${pkgs.join(", ")}`];
  for (const name of pkgs) {
    if (!pkgHasTest(repoRoot, name)) {
      out.push(`  skip ${name} (no test script).`);
      continue;
    }
    try {
      execSync(`npm run test --workspace packages/${name} --silent`, {
        cwd: repoRoot,
        encoding: "utf8",
        stdio: "pipe",
      });
      out.push(`  ok   ${name} tests`);
    } catch (e) {
      out.push(`  FAIL ${name} tests`);
      const tail = String(e.stdout || e.stderr || e.message || "").split("\n").slice(-8).join("\n");
      if (tail.trim()) out.push(tail);
    }
  }
  process.stdout.write(out.join("\n") + "\n");
  process.exit(0);
}

main();
