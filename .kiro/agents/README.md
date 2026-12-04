# Kiro tooling for the Ghost Exam repo

This directory holds the custom agent and, alongside `.kiro/hooks/`, the
workspace automation used to build this repo with Kiro CLI V3.

## Documentation used

The agent and hook configurations here follow the current Kiro docs:

- Custom agents (configuration reference): https://kiro.dev/docs/custom-agents/configuration-reference/
- Hooks (overview and schema): https://kiro.dev/docs/hooks/
- Hook types (triggers): https://kiro.dev/docs/hooks/types/
- Hook actions (command exit-code behaviour): https://kiro.dev/docs/hooks/actions/

## What is here

- `builder.json` — the implementation agent (V3 schema). Capability-based
  `permissions.rules`, not the legacy `allowedTools`/`toolsSettings` keys. Tools:
  `read`, `write`, `shell`, and the `@ghost-exam` MCP server (harmless before the
  server exists).
- `examinee.json` — the Ghost Exam examinee agent (V3 schema). A static mirror of
  the runner's verified examinee launch: `buildExamineeAgentConfig` in
  `packages/runner/src/harness/kiro.ts` is the single source of truth for runtime
  isolation. This config reproduces its output: `tools: ["@ghost_exam"]` only (no
  built-in tool), the sole `ghost_exam` MCP server launched by the installed local
  command (`ghost-exam-practice kiro --assigned`, on `PATH`, no private absolute
  path, no npx download, no env interpolation), fail-closed `permissions.rules`
  (`allow mcp ghost_exam/*`; `deny fs_read **`; `deny fs_write **`; `deny shell *`),
  and empty `resources` / `hooks` / `prompt`. It handles no credential and
  references no key env var. A local attempt sits the exam under the same
  constraints as a ranked attempt.
  `packages/mcp-server/test/kiro-agents.test.ts` asserts this equivalence.
- `proctor.json` — the Ghost Exam operator (proctor) agent, kept separate from the
  examinee. It drives the exam as an operator, not as a ranked examinee: it holds
  the operator-mode ghost-exam tools (`@ghost_exam` launched by
  `ghost-exam-practice kiro`, without `--assigned`, so `list_tasks` is available
  and it can explore the reference steps), builds exam inputs and prepares the
  frozen snapshot cache. Its repository and build access is explicit and scoped
  (`fs_read` to the repo build dirs, `fs_write` only to the local snapshot cache,
  `shell` only to the exam build/prepare npm scripts), never `**` / `*`, with
  fail-closed deny rules after the scoped allows, and it carries the workspace
  integrity guard hook (as the builder config does). So build and repository
  access never leaks into an attempt.

## Workspace MCP config (`.kiro/settings/mcp.json`)

`.kiro/settings/mcp.json` declares the `ghost_exam` server for a local operator
(operator mode: `ghost-exam-practice kiro`, without `--assigned`). The installed
local command mints a unique run id and an external trace directory on its own,
outside the repository tree, with no env interpolation and no npx download. In
operator mode, call `list_tasks` to see the tasks, then `start_exam` with the
chosen task id.


## Workspace hooks (`.kiro/hooks/`)

Workspace hooks protect every Kiro session in this repo, not only `builder`. Each
runs a Node script in `scripts/hooks/`:

- `session-start.json` → `context.mjs` (SessionStart): branch, `git status --short`,
  whether `exam/v1.0.lock.json` exists, and the unchecked tasks of the named spec.
- `integrity-guard.json` → `guard.mjs` (PreToolUse, one entry each for `shell`,
  `write`, `read`): the integrity guard. Blocks non-local or forced pushes,
  `git remote add`, `gh repo`, mutating `gh api`, `npm publish`, Hugging Face
  uploads, reading `.env`, reading pre-work notes (`research/**` and
  `KIROWEEN_2026_GUIDE.md`), writing under `runs/` except `runs/index.json`,
  writing a file frozen in `exam/v1.0.lock.json`, and writing outside the repo.
- `after-write.json` → `after-write.mjs` (PostToolUse / write): runs the targeted
  check for the changed path; missing npm scripts are skipped with a note.
- `on-task-done.json` → `on-task-done.mjs` (PostTaskExecution): tests the packages
  changed since HEAD.

Unit tests for the guard live in `scripts/hooks/test/guard.test.ts`.
