---
inclusion: always
---

# Tech

## Stack
- Node 22 LTS, TypeScript (strict), ESM only, npm workspaces.
- Tests: Vitest. Property-based tests use **fast-check** and live in `*.property.test.ts`.
- Validation: zod 4. MCP: `@modelcontextprotocol/sdk` (stdio transport).
- Emulator: `v86` (npm) in Node and in the browser.
- Site: Vite + React + TypeScript, static output deployed to GitHub Pages.

## Conventions
- Small modules with named exports and no default exports.
- Every pure function stays pure. In particular, graders and the moments detector never do I/O.
- Code shared between Node and the browser (`fat12`, `exam`, trace types) must not import Node built-ins. Platform code goes in `src/node/` or `src/browser/`.
- **Contracts are shared types.** The task schema, the trace schema and the MCP tool contract live in the contracts package. Change them only through a contract-change task, never ad hoc inside a feature.
- Errors carry an actionable message, and the CLI prints them without a stack trace unless `DEBUG=1`.
- Prefer streams and line-delimited JSON (JSONL) for traces. Keep a 40-step trace under 300 KB.

## Testing rules
- Every requirement in a spec is covered by at least one test, and the test name cites the requirement id, for example `R2.3`.
- Write property tests whenever a spec lists a property. Default runs: 200 cases in CI and 1,000 cases locally via `PBT_RUNS`.
- Emulator integration tests are tagged `@slow` and run with `npm run test:slow`.
- Every exam task has a reference solution and a blank attempt. The test suite asserts that the reference scores 1.0 and the blank scores 0.0.

## Cross-platform
- **All commands run in Linux (WSL)**: npm, node, git and Kiro CLI, including in the checkout under `/mnt/c/Projects/Kiro`. Never run npm from Windows in this repo.
- Keep code portable anyway, since judges may clone it on any OS: `path` APIs, no shell-specific npm scripts, and no `rm -rf` (use Node scripts).
- Line endings: LF everywhere, **except** DOS-side text such as `.BAS`, `.BAT`, the exam `.TXT` fixtures and `CONFIG.SYS`/`AUTOEXEC.BAT`, which **must be CRLF**. `.gitattributes` enforces this, and the disk builder writes CRLF explicitly.
- Never commit `node_modules`.

## Secrets and configuration
- Keys come only from environment variables (`.env`, gitignored): `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `GHOST_EXAM_BUDGET_USD`.
- Document every variable in `.env.example`. Never log a key, and never write a key into a trace.

## Dependencies
- Add a dependency only when it removes real work. Runtime JavaScript dependencies must be MIT, BSD, Apache-2.0, ISC or LGPL.
- GPL is allowed only for DOS-side assets under `third_party/`, which are redistributed with their license texts.
- Record every third-party asset in `third_party/NOTICES.md`.

## Language
- Code, comments, docs, commit messages and UI text are all in English.
