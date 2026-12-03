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
