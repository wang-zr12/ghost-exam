// Codex per-attempt isolation plan (pure given an existence predicate).
//
// `codex app-server` has no `--ignore-user-config`, so the subscription CLI
// would otherwise read the operator's personal `config.toml`, `AGENTS.md`,
// skills, plugins, rules and hooks. The approved approach runs the app-server
// inside a private bwrap (bubblewrap) mount namespace that MASKS those personal
// files with empty scratch files/dirs, while leaving the subscription HOME path
// and its auth untouched — Codex keeps managing its own login, and the runner
// never reads, copies or inspects any credential.
//
// This module builds the bwrap argv plan: which paths to mask with an empty
// file, which directories to mask with an empty dir, and the scratch config to
// drop in. It spawns nothing and does no I/O of its own; existence is decided by
// an injectable predicate (defaulting to `fs.existsSync`) so a test can plan
// against a synthetic profile with no real home, auth or config touched. The
// driver child materializes the scratch file/dir and runs bwrap with this argv.
// Fail-closed is the caller's job: if bwrap is unavailable, the driver refuses
// to launch rather than exposing personal config.
//
// Mount-plan rules this module must hold:
//   * Only mask a path that genuinely exists. bwrap aborts (or, worse, silently
//     creates an unintended host mountpoint) when a bind target is absent, so a
//     mask over an absent `config.toml` / `AGENTS.md` is never emitted.
//   * The filesystem is shared READ-ONLY (`--ro-bind / /`), never `--dev-bind`.
//     Only the explicit, already-existing locations the CLI legitimately needs
//     for its scratch workspace and subscription state are re-bound writable,
//     and only when they exist. Auth is never inspected; CODEX_HOME is neither
//     relocated nor read — it is simply granted write access so Codex keeps
//     managing its own login.
//   * `/tmp` is NOT replaced by a tmpfs: doing so would hide the per-attempt
//     model catalog, the scratch file/dir and the temp workspace that live
//     under it. Scratch /tmp stays writable through the writable binds below.
//   * cwd and the model-catalog path are passed through untouched (the caller
//     sets bwrap's cwd and the catalog path; this module never rewrites them).

import { existsSync } from "node:fs";
import { dirname } from "node:path";

/** A path-existence predicate. Defaults to {@link existsSync}; injectable for tests. */
export type PathExistsPredicate = (path: string) => boolean;

/** Inputs for {@link buildCodexIsolationPlan}. */
export interface CodexIsolationInput {
  /** Absolute path to the Codex config dir (e.g. ~/.codex), never written. */
  readonly codexConfigDir: string;
  /**
   * Absolute instruction-ancestor dirs whose AGENTS.md / AGENTS.override.md
   * must be masked (the cwd and its parents up to the mount root). The driver
   * passes the resolved list; this module only plans the masks.
   */
  readonly instructionAncestorDirs: readonly string[];
  /** Absolute path to an empty scratch file the driver will create. */
  readonly scratchFilePath: string;
  /** Absolute path to an empty scratch directory the driver will create. */
  readonly scratchDirPath: string;
  /** Absolute path to the bwrap binary (resolved by the driver). */
  readonly bwrapPath: string;
  /** The codex CLI argv to run inside the namespace (command + args). */
  readonly innerCommand: string;
  readonly innerArgs: readonly string[];
  /**
   * Existing directories the inner CLI legitimately needs to WRITE: its scratch
   * workspace and its subscription-state dir. The filesystem is otherwise bound
   * read-only. Each is re-bound writable only when it exists. Typically the
   * per-attempt workspace (the bwrap cwd), the driver's scratch root under /tmp,
   * and the Codex config/home dir. Auth inside is never inspected.
   */
  readonly writableDirs?: readonly string[];
  /**
   * Existence predicate (injectable for tests). Defaults to `fs.existsSync`.
   * It is only ever called on the known, caller-supplied paths below; it never
   * walks a tree, reads contents, or inspects auth.
   */
  readonly exists?: PathExistsPredicate;
}

/** Config files masked with an empty scratch file, relative to the config dir. */
export const CODEX_MASKED_CONFIG_FILES: readonly string[] = [
  "config.toml",
  "AGENTS.md",
  "AGENTS.override.md",
];

/** Directories masked with an empty scratch dir, relative to the config dir. */
export const CODEX_MASKED_CONFIG_DIRS: readonly string[] = [
  "skills",
  "plugins",
  "rules",
  "hooks",
];

/** AGENTS instruction files masked in each ancestor dir. */
export const CODEX_MASKED_INSTRUCTION_FILES: readonly string[] = [
  "AGENTS.md",
  "AGENTS.override.md",
];

/** The plan: a bwrap argv plus the scratch paths the driver must create. */
export interface CodexIsolationPlan {
  readonly command: string;
  readonly args: readonly string[];
  /** The empty file the driver must create before running (bind target). */
  readonly scratchFilePath: string;
  /** The empty dir the driver must create before running (bind target). */
  readonly scratchDirPath: string;
  /** Human-readable summary of exactly what is masked (for the audit log). */
  readonly maskedPaths: readonly string[];
}

/**
 * Join a directory and a relative name into an absolute path, trimming any
 * trailing slashes on the directory so `/home/x/` + `config.toml` is clean.
 */
function join(dir: string, name: string): string {
  return `${dir.replace(/\/+$/, "")}/${name}`;
}

/**
 * Derive the writable binds from the known inputs when the caller does not name
 * them. These are the legitimate scratch/subscription locations only:
 *   - the per-attempt scratch root: the parent dir of the scratch file and the
 *     scratch dir (where the model catalog also lives, under /tmp);
 *   - the examinee cwd: the deepest (first) instruction-ancestor dir;
 *   - the subscription-state dir: `codexConfigDir`.
 * Existence is decided by the caller's predicate later; this only collects
 * candidate paths and never reads any of them.
 */
function defaultWritableDirs(input: CodexIsolationInput): string[] {
  const dirs: string[] = [];
  const scratchRoot = dirname(input.scratchFilePath);
  if (scratchRoot.length > 0) {
    dirs.push(scratchRoot);
  }
  const scratchDirRoot = dirname(input.scratchDirPath);
  if (scratchDirRoot.length > 0) {
    dirs.push(scratchDirRoot);
  }
  const cwd = input.instructionAncestorDirs[0];
  if (typeof cwd === "string" && cwd.length > 0) {
    dirs.push(cwd);
  }
  if (input.codexConfigDir.length > 0) {
    dirs.push(input.codexConfigDir);
  }
  return dirs;
}

/**
 * Build the bwrap plan.
 *
 * The namespace shares the real filesystem READ-ONLY via `--ro-bind / /`, so
 * nothing outside the explicit writable binds can be mutated and the
 * subscription HOME/auth stays exactly where Codex expects it (readable, never
 * inspected here). A minimal `/dev` is provided with `--dev /dev`. The writable
 * binds re-grant write access to only the already-existing scratch workspace
 * and subscription-state directories the CLI needs — nothing else, and never a
 * path that does not already exist.
 *
 * Empty scratch then overlays each personal config file/dir and each AGENTS
 * instruction file THAT EXISTS, so none of the operator's project/global
 * skills, rules, plugins, hooks or AGENTS instructions reach the examinee.
 * These read-only masks are emitted last, after the writable binds, so they
 * stay effective even where the config/home dir is itself writable. A mask over
 * an absent path is never emitted: bwrap would otherwise abort or create an
 * unintended host mountpoint.
 *
 * The auth path is never bound to scratch and never read here: it is simply not
 * in the mask set, so Codex continues to manage it.
 */
export function buildCodexIsolationPlan(
  input: CodexIsolationInput,
): CodexIsolationPlan {
  if (input.bwrapPath.length === 0) {
    throw new Error(
      "Codex isolation requires bwrap; app-server has no --ignore-user-config, so personal config must be masked. " +
        "bwrap (bubblewrap) was not found — refusing to launch and expose personal config.",
    );
  }

  const exists: PathExistsPredicate = input.exists ?? existsSync;
  const args: string[] = [];
  const masked: string[] = [];

  // Share the host filesystem READ-ONLY. Unlike `--dev-bind / /`, this leaves
  // nothing on the host writable; the subscription auth under HOME stays
  // readable (and is never inspected here). A minimal /dev is provided so the
  // CLI has working device nodes without writable access to the real /dev.
  args.push("--ro-bind", "/", "/");
  args.push("--dev", "/dev");

  // Re-grant write access to only the existing scratch/subscription dirs the
  // CLI legitimately needs. We never create these; an absent one is skipped so
  // bwrap cannot fabricate a host mountpoint. `/tmp` is deliberately NOT a
  // tmpfs, so the per-attempt catalog, scratch file/dir and workspace that live
  // under it remain visible while staying writable through these binds.
  //
  // When the caller does not name the writable set explicitly, derive it from
  // the known inputs: the per-attempt scratch root (where the model catalog and
  // the scratch file/dir live, under /tmp), the examinee cwd (the deepest
  // instruction-ancestor dir), and the subscription-state dir. None of these is
  // inspected; the config/home dir is granted write so Codex keeps managing its
  // own login, with the config masks below layered on top read-only.
  const writableDirs = input.writableDirs ?? defaultWritableDirs(input);
  const emittedWritable = new Set<string>();
  for (const dir of writableDirs) {
    if (dir.length > 0 && !emittedWritable.has(dir) && exists(dir)) {
      args.push("--bind", dir, dir);
      emittedWritable.add(dir);
    }
  }

  args.push("--die-with-parent");
  args.push("--unshare-pid");

  // Mask each personal config file that exists with the empty scratch file.
  for (const rel of CODEX_MASKED_CONFIG_FILES) {
    const target = join(input.codexConfigDir, rel);
    if (exists(target)) {
      args.push("--ro-bind", input.scratchFilePath, target);
      masked.push(target);
    }
  }
  // Mask each personal config directory that exists with the empty scratch dir.
  for (const rel of CODEX_MASKED_CONFIG_DIRS) {
    const target = join(input.codexConfigDir, rel);
    if (exists(target)) {
      args.push("--ro-bind", input.scratchDirPath, target);
      masked.push(target);
    }
  }
  // Mask AGENTS instructions in every applicable instruction-ancestor dir that
  // actually carries one.
  for (const dir of input.instructionAncestorDirs) {
    for (const name of CODEX_MASKED_INSTRUCTION_FILES) {
      const target = join(dir, name);
      if (exists(target)) {
        args.push("--ro-bind", input.scratchFilePath, target);
        masked.push(target);
      }
    }
  }

  // Finally the inner command: the codex app-server launch. cwd and the model
  // catalog path are set by the caller and passed through unchanged.
  args.push(input.innerCommand, ...input.innerArgs);

  return {
    command: input.bwrapPath,
    args,
    scratchFilePath: input.scratchFilePath,
    scratchDirPath: input.scratchDirPath,
    maskedPaths: masked,
  };
}
