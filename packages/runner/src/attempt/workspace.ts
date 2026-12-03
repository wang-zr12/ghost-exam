// The isolated attempt workspace (R2, R19).
//
// Each attempt runs in an empty temp directory created OUTSIDE the repository
// tree, holding only the harness's declared config files and no repository file
// (R2.1, R2.2). The runner never copies a credential or login token into it
// (R2.7, R19.5). It is removed with fs.rm, never a shell `rm -rf` (R2.8, R20.4).

import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RunnerError } from "../util/errors.js";
import type { SeedFile } from "../harness/types.js";

// The repo root, derived once from this module's location, used to guard that a
// workspace is never created inside the repository.
function repoRoot(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "..", "..", "..", "..");
}

export interface Workspace {
  readonly dir: string;
}

// Create an empty temp workspace outside the repo. Throws if the resolved path
// is under the repo root (R2.1).
export function createWorkspace(prefix: string = "ghost-exam-"): Workspace {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  const resolved = path.resolve(dir);
  const root = repoRoot();
  if (isUnder(resolved, root)) {
    // Clean up and refuse: an attempt workspace inside the repo could let the
    // examinee read reference solutions or graders.
    rmSync(resolved, { recursive: true, force: true });
    throw new RunnerError(
      `temp workspace ${resolved} resolved under the repo root ${root}; refusing to run an attempt inside the repository`,
    );
  }
  return { dir: resolved };
}

// Seed only the harness's declared config files into the workspace. Nothing
// from the repository is copied (R2.2). After seeding, assert the directory
// holds only the declared files (R2.9).
export function seedConfigFiles(
  ws: Workspace,
  files: readonly SeedFile[],
): void {
  const declared = new Set<string>();
  for (const file of files) {
    const target = path.resolve(ws.dir, file.relPath);
    if (!isUnder(target, ws.dir)) {
      throw new RunnerError(
        `config file ${file.relPath} resolves outside the workspace; refusing to write it`,
      );
    }
    mkdirSync(path.dirname(target), { recursive: true });
    writeFileSync(target, file.contents, "utf8");
    // Record the top-level entry the file lives under.
    const rel = path.relative(ws.dir, target);
    const top = rel.split(path.sep)[0] ?? rel;
    declared.add(top);
  }
  assertOnlyDeclared(ws, declared);
}

// List the workspace's top-level entries and fail if any is not a declared
// config entry — in particular, no repository marker ever appears (R2.9).
function assertOnlyDeclared(ws: Workspace, declared: Set<string>): void {
  const entries = readdirSync(ws.dir);
  for (const entry of entries) {
    if (!declared.has(entry)) {
      throw new RunnerError(
        `workspace ${ws.dir} contains an undeclared entry "${entry}"; only harness config files may be seeded`,
      );
    }
  }
}

// Remove the workspace. Never a shell `rm -rf` (R2.8, R20.4).
export function removeWorkspace(ws: Workspace): void {
  rmSync(ws.dir, { recursive: true, force: true });
}

function isUnder(target: string, dir: string): boolean {
  const rel = path.relative(dir, target);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}
