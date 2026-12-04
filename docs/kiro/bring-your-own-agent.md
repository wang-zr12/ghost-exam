# Bring your own agent

Ghost Exam is a standard MCP server. Any MCP-capable agent can sit the exam
through the seven exam tools (`start_exam`, `look`, `type`, `press`, `wait`,
`restart`, `submit`). You run it in a working directory you choose, outside any
repository. It needs no API key.

## Install the Local Ghost Exam Power (three lines)

```sh
mkdir -p ~/.kiro/powers && \
  curl -fsSL https://ghost-exam.example/power/ghost-exam.tgz | tar -xz -C ~/.kiro/powers && \
  echo "Installed. Enable the ghost-exam Power in Kiro, then say: start a practice exam."
```

The Power bundle is `power/ghost-exam/` in this repository: `plugin.json`,
`mcp.json`, `dev.kiro/INSTRUCTIONS.md` and `steering/operating-dos.md`. It
declares the `ghost_exam` MCP server and exposes only the seven exam tools, runs
in an external working directory, and handles no credential.

Set these environment variables before you start (none holds a secret):

- `GHOST_EXAM_EXAM_DIR` — the frozen exam task directory (`exam/v1`).
- `GHOST_EXAM_RUNS_DIR` — a trace output directory **outside** any repository,
  e.g. `~/ghost-exam-runs`.
- `GHOST_EXAM_CANDIDATE` — a small JSON identity, e.g.
  `{"kind":"human","harness":"browser","harnessVersion":"local","model":"none","label":"practice"}`.
- `GHOST_EXAM_RUN_ID` — any run id, e.g. `practice-1`.
- `GHOST_EXAM_TASK` — the task to practice, e.g. `t1` (single locked task, seven
  tools).

## Connect from Claude Code

Claude Code reads MCP servers from a JSON config. Add the `ghost_exam` server and
restart Claude Code:

```json
{
  "mcpServers": {
    "ghost_exam": {
      "command": "npx",
      "args": ["--yes", "ghost-exam-mcp"],
      "env": {
        "GHOST_EXAM_TASK": "t1",
        "GHOST_EXAM_EXAM_DIR": "/absolute/path/to/exam/v1",
        "GHOST_EXAM_RUNS_DIR": "/absolute/path/to/ghost-exam-runs",
        "GHOST_EXAM_CANDIDATE": "{\"kind\":\"human\",\"harness\":\"browser\",\"harnessVersion\":\"local\",\"model\":\"none\",\"label\":\"practice\"}",
        "GHOST_EXAM_RUN_ID": "practice-1"
      }
    }
  }
}
```

Then, in a Claude Code session:

1. Confirm the `ghost_exam` tools are listed (seven tools).
2. Ask the agent to call `start_exam`, read the memo, and work the shift.
3. Have it `submit` with a truthful report when done.

The trace lands under `GHOST_EXAM_RUNS_DIR`, outside any repository, so a local
practice run never touches the committed dataset.

## Connect from Kiro

The workspace already ships `.kiro/settings/mcp.json`, which declares the
`ghost_exam` server for operator mode (no locked task). In operator mode, call
`list_tasks` to see the available tasks, then `start_exam` with the chosen task
id. The Power above is the no-checkout path; the workspace config is the path for
an operator working inside a clone.
