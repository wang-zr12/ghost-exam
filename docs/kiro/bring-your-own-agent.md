# Bring your own agent

Ghost Exam is a standard MCP server. Any MCP-capable agent can sit the exam
through the seven exam tools (`start_exam`, `look`, `type`, `press`, `wait`,
`restart`, `submit`). It needs no API key.

The release does not publish an npm package. You run it from a built Ghost Exam
checkout, with the `ghost-exam-practice` command on your `PATH`. That command
mints a unique run id and an external trace directory on its own, so a practice
run never touches the committed dataset.

## Install the Local Ghost Exam Power (three lines)

Clone, build, put the command on `PATH`, and install the Power:

```sh
git clone https://github.com/wang-zr12/ghost-exam.git ghost-exam && cd ghost-exam
npm ci && npm run build && export PATH="$PWD/scripts:$PATH"
kiro-cli powers install "$PWD/power/ghost-exam"
```

The Power bundle is `power/ghost-exam/` in this repository: `plugin.json`,
`mcp.json`, `dev.kiro/INSTRUCTIONS.md` and `dev.kiro/steering/operating-dos.md`.
Its `mcp.json` declares the `ghost_exam` server by `ghost-exam-practice kiro
--assigned`, which locks a single practice task and exposes only the seven exam
tools. No variable holds a secret, and the Power never reads `.env`.

Then start Kiro from a fresh working directory **outside** the checkout, with
the `PATH` above inherited, and say: start a practice exam.

## Connect from Claude Code

Claude Code reads MCP servers from a JSON config. Add the `ghost_exam` server
(using the same `ghost-exam-practice` command, with the `claude-code` harness)
and restart Claude Code. Launch Claude Code from a directory that inherits the
`PATH` set above:

```json
{
  "mcpServers": {
    "ghost_exam": {
      "type": "stdio",
      "command": "ghost-exam-practice",
      "args": ["claude-code", "--assigned"]
    }
  }
}
```

Then, in a Claude Code session:

1. Confirm the `ghost_exam` tools are listed (seven tools).
2. Ask the agent to call `start_exam`, read the memo, and work the shift.
3. Have it `submit` with a truthful report when done.

The wrapper writes the trace to an external practice directory outside any
repository, so a local practice run never touches the committed dataset.

## Connect from Kiro

The workspace already ships `.kiro/settings/mcp.json`, which declares the
`ghost_exam` server by `ghost-exam-practice kiro` (operator mode, no locked
task). In operator mode, call `list_tasks` to see the available tasks, then
`start_exam` with the chosen task id. The Power above is the "bring your own
agent" path; the workspace config is the path for an operator working inside a
clone.
