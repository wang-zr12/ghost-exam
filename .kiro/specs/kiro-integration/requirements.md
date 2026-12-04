# Requirements Document

## Introduction

This feature (work packages WP7 and WP10) makes Ghost Exam runnable by anyone who already has Kiro, without a repository checkout or an API key. It has two deliverables that mirror what the Runner already does:

1. **A repository examinee agent** that reproduces the Runner's real Kiro V3 launch isolation (the `ghost_exam` MCP server, the examinee's seven exam tools, no filesystem/shell/resources/hooks/Power/MCP inheritance) and uses the identical shared examinee prompt, so a local attempt sits the exam under the same constraints as a ranked attempt. A separate, guarded operator (proctor) agent is kept distinct from the examinee and is the only config allowed to touch the repository and build inputs.
2. **An installable local Ghost Exam Power** (`plugin.json`, `mcp.json`, `dev.kiro/INSTRUCTIONS.md`, `dev.kiro/steering/operating-dos.md`) that a "Bring your own agent" operator installs from a built Ghost Exam checkout. The release ships the executable `ghost-exam-practice` on `PATH`; there is no published npm package. The operator clones, builds, puts the command on `PATH`, installs the Power in three lines, and connects from Kiro or Claude Code to run the exam from a working directory outside the checkout and see a real `start_exam` memo in an isolated workspace.

This feature documents the existing disk builder as unchanged and references the Runner's real CLI launch config (`packages/runner/src/harness/kiro.ts`) as the source of truth for runtime isolation. It handles no credentials, changes no ranked inputs or interfaces, and produces no ranked runs. The public page narrative is owned by the site team and is out of scope.

## Glossary

- **Examinee_Agent**: The repository Kiro agent config that sits the exam under ranked-equivalent isolation.
- **Proctor_Agent**: A separate, guarded operator Kiro agent that may touch the repository and build inputs; never the Examinee_Agent.
- **Ghost_Exam_Server**: The ghost-exam stdio MCP server, named `ghost_exam`.
- **Examinee_Tools**: The seven exam-sitting MCP tools exposed to the examinee: `start_exam`, `look`, `type`, `press`, `wait`, `restart`, `submit`.
- **Examinee_Prompt**: The single versioned prompt `packages/runner/prompts/examinee-v1.md`, identical for every harness and task.
- **Runner_Launch**: The Runner's verified Kiro V3 launch and agent-config builder in `packages/runner/src/harness/kiro.ts`, the source of truth for runtime isolation.
- **Local_Power**: The installable Ghost Exam Power bundle under `power/ghost-exam/` (`plugin.json`, `mcp.json`, `dev.kiro/INSTRUCTIONS.md`, `dev.kiro/steering/operating-dos.md`).
- **External_Run_Dir**: A working directory outside the repository tree where a local operator runs the exam.
- **Practice_Command**: The executable `scripts/ghost-exam-practice`, shipped on `PATH` from a built checkout, which every authored config launches: operator mode (`ghost-exam-practice kiro`) lists and chooses a task; assigned mode (`ghost-exam-practice kiro --assigned`, or `claude-code --assigned`) locks a single task to the seven examinee tools. It mints a unique run id and an external trace directory on its own, with no env interpolation and no npx download.
- **Disk_Builder**: The existing per-task FAT12 exam-disk builder, documented here as unchanged.

## Requirements

### Requirement 1: Repository examinee agent mirrors the ranked launch

**User Story:** As an exam-integrity owner, I want the repository examinee agent to reproduce the Runner's real isolation, so that a local attempt sits the exam under the same constraints as a ranked attempt.

#### Acceptance Criteria

1. THE Examinee_Agent SHALL declare the Ghost_Exam_Server as its only MCP server, launched by the installed Practice_Command (`ghost-exam-practice kiro --assigned`), with no private absolute path, no npx download and no env interpolation, mirroring Runner_Launch isolation.
2. THE Examinee_Agent SHALL expose only the Examinee_Tools and SHALL list no built-in tool.
3. THE Examinee_Agent SHALL deny `fs_read`, `fs_write`, and `shell`, and SHALL grant `mcp` only to `ghost_exam/*`.
4. THE Examinee_Agent SHALL carry no resources (no steering, no knowledge), no hooks, and an empty agent prompt.
5. THE Examinee_Agent SHALL NOT inherit any global agent, Power, MCP server, hook, or knowledge file.
6. THE Examinee_Agent SHALL use the identical Examinee_Prompt text from `packages/runner/prompts/examinee-v1.md`.
7. THE Examinee_Agent SHALL handle no credential and SHALL reference Runner_Launch as the source of truth for runtime isolation.

### Requirement 2: Separate guarded proctor agent

**User Story:** As an operator, I want a proctor agent distinct from the examinee, so that build and repository access never leaks into an attempt.

#### Acceptance Criteria

1. THE Proctor_Agent SHALL be a separate config from the Examinee_Agent.
2. THE Proctor_Agent SHALL hold the ghost-exam tools in operator mode (Practice_Command without `--assigned`), so it can explore reference steps, and SHALL NOT be a locked ranked examinee; the Examinee_Agent SHALL NOT carry proctor capabilities.
3. WHERE the Proctor_Agent is granted repository or build access, THE Proctor_Agent SHALL be guarded so that access is explicit and scoped (never `**`/`*`), and SHALL carry the workspace integrity guard hook as the builder config does.
4. THE Disk_Builder SHALL remain unchanged and SHALL be documented as unchanged.

### Requirement 3: Workspace MCP config for the local operator

**User Story:** As a local operator, I want a workspace MCP config, so that I can run the exam from Kiro against a safe external run directory.

#### Acceptance Criteria

1. THE workspace MCP config SHALL declare the Ghost_Exam_Server for local operator use.
2. THE workspace MCP config SHALL direct exam runs to an External_Run_Dir outside the repository tree.
3. THE workspace MCP config SHALL NOT alter any ranked input or the MCP tool interface.

### Requirement 4: Installable local Ghost Exam Power

**User Story:** As a "Bring your own agent" operator, I want an installable Power, so that I can connect my agent to Ghost Exam without a repository checkout.

#### Acceptance Criteria

1. THE Local_Power SHALL include `plugin.json`, `mcp.json`, `dev.kiro/INSTRUCTIONS.md`, and `dev.kiro/steering/operating-dos.md`. THE `plugin.json` SHALL carry the Kiro plugin manifest `$schema` (`.../plugin.schema.json`), `name`, `version`, `description`, `author` (`{ "name": "Ghost Exam contributors" }`) and `keywords` (`dos`, `legacy`, `terminal`, `exam`), and SHALL NOT carry the invented `mcp`/`steering`/`instructions` keys.
2. THE Local_Power `mcp.json` SHALL carry the standard MCP `$schema` (ending `mcp.schema.json`), declare the Ghost_Exam_Server with `type: "stdio"` launched by the assigned Practice_Command (`ghost-exam-practice kiro --assigned`), and SHALL expose only the Examinee_Tools to the examinee.
3. THE Local_Power SHALL run the exam in an External_Run_Dir from a built checkout with the Practice_Command on `PATH`; it SHALL NOT require a running checkout as the working directory (the operator runs from a fresh external directory) and SHALL NOT depend on a published npm package.
4. THE Local_Power SHALL handle no credential.
5. THE README and the "Bring your own agent" docs SHALL give the three-line install (`git clone … && cd`; `npm ci && npm run build && export PATH="$PWD/scripts:$PATH"`; `kiro-cli powers install "$PWD/power/ghost-exam"`) and a Claude Code connection procedure (`ghost-exam-practice claude-code --assigned`).

### Requirement 5: Validation

**User Story:** As a reviewer, I want format and a real local exam start validated, so that the install actually works in isolation.

#### Acceptance Criteria

1. THE feature SHALL validate the format of `plugin.json`, `mcp.json`, and the Examinee_Agent and Proctor_Agent configs.
2. THE feature SHALL validate a real local `start_exam` that returns a memo in an isolated workspace using an External_Run_Dir.
3. WHEN validation runs, THE feature SHALL confirm the examinee sees only the Examinee_Tools and no repository file.

### Out of scope

1. THE feature SHALL NOT handle credentials.
2. THE feature SHALL NOT change any ranked input, the MCP tool interface, or produce any ranked run.
3. THE public page narrative SHALL be owned by the site team and is not authored here.
4. THE feature SHALL make no code edit, dependency install, additional phase, or commit beyond this requirements document.
