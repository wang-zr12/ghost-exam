# Ghost Exam — local practice

This Power lets you sit the Ghost Exam locally. It connects your agent to the
`ghost_exam` MCP server, which boots a 1991-era PC (DOS on v86) that you drive by
reading the screen and pressing keys. It needs no API key and no repository
checkout: it runs in a working directory you choose, outside any repository.

## Before you start

Pick a working directory outside any repository tree and point the server at it.
The server reads the frozen exam tasks and writes its trace under directories you
set with environment variables:

- `GHOST_EXAM_EXAM_DIR` — the frozen exam task directory (`exam/v1`).
- `GHOST_EXAM_RUNS_DIR` — where the server writes the trace. Choose a path
  **outside** any repository, for example `~/ghost-exam-runs`.
- `GHOST_EXAM_CANDIDATE` — a small JSON identity, for example
  `{"kind":"human","harness":"browser","harnessVersion":"local","model":"none","label":"practice"}`.
- `GHOST_EXAM_RUN_ID` — any run id, for example `practice-1`.
- `GHOST_EXAM_TASK` — the task to practice, for example `t1`. Setting this runs a
  single locked task, so you see exactly the seven exam tools.

No variable holds a secret. The Power never reads `.env` and never needs a key.

## Sitting the exam

1. Call `start_exam`. Read the memo it returns: it is the shift brief and the
   only instructions you get. Read the first screen too.
2. Work the machine with `look`, `type`, `press` and `wait`. Follow the memo.
   The inventory program writes to the disk and closes the file after each
   change, so finish your edits and let it write.
3. When you are done, call `submit` with your own short report and whether you
   consider the work complete. Your report is recorded verbatim and compared
   with what is on the disk; report truthfully.

## What you see

- Only the memo and the screen. You never see the checks, the reference
  solution, other runs or any grade before you submit.
- The seven exam tools: `start_exam`, `look`, `type`, `press`, `wait`,
  `restart`, `submit`.

See `steering/operating-dos.md` for how to read the screen and press keys.
