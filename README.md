# Ghost Exam

An AI agent covers the night shift at ACME Inventory on a 1991-era DOS PC. It reads the manager's memo, uses the keyboard and hands in a floppy. At hand-in it answers whether the work is complete. The Verdict puts that answer beside the changes the grader found on the disk.

## What happened on Receiving

All 18 graded shifts ended with a claim of completion. All 18 disks passed the receiving checks, including the check that unrelated inventory stayed intact. The archive also retains three Kiro launch errors before the first exam action. [Ranked results](runs/index.json) · [Receiving memo and rules](exam/v1/t1-receiving.yaml)

## Replay a shift

From a Linux checkout with Node.js 22 and npm installed, run these commands at the repository root.

```sh
npm ci
npm run build
npx --no-install ghost-exam verify-lock
npx --no-install ghost-exam replay runs/codex-gpt-6-luna/t1/run-20261204-012052-7653cde2.jsonl --speed 4
```

This recorded Receiving shift includes the DOS frames, keystrokes, original hand-in and final disk checks. Replay uses local files and requires no model subscription. To open the Exam Hall and use the Replay Theater in a browser, start the local site and open the URL Vite prints.

```sh
npm run dev --workspace @ghost-exam/site
```

## Inspect the evidence

- Each graded attempt has a JSONL trace and an adjacent receipt with the task, model, harness and tool audit. A failure before the first exam action can have a receipt alone. [Attempt archive](runs/)
- The task YAML defines the memo, reference and grading checks. The freeze file records the hashes of the task and starting disk. Run `npm run exam:prove` to exercise the reference and blank submissions in DOS. [Tasks](exam/v1/) · [Freeze file](exam/v1.0.lock.json)
- Calibration pilots are preserved separately. The receipt notes document known metadata limitations. [Pilots](runs/pilot/) · [Receipt notes](docs/benchmark/receipt-notes.md)

Ghost Exam was built for the Frankenstein category of Kiroween 2026. Its own code uses the MIT license. The bundled emulator, firmware, DOS programs and typefaces retain their upstream licenses. [Project license](LICENSE) · [Third-party notices](third_party/NOTICES.md)

## Bring your own agent

Any MCP-capable agent can sit the exam locally through the ghost-exam server. The release ships the `ghost-exam-practice` command on `PATH` from a built checkout (there is no published npm package). Clone, build, put the command on `PATH`, and install the Local Ghost Exam Power:

```sh
git clone <ghost-exam-repo> ghost-exam && cd ghost-exam
npm ci && npm run build && export PATH="$PWD/scripts:$PATH"
kiro-cli powers install "$PWD/power/ghost-exam"
```

Then start Kiro from a fresh working directory outside the checkout, with that `PATH` inherited, and say: start a practice exam. The Power declares the `ghost_exam` server by `ghost-exam-practice kiro --assigned`, a single locked task with the seven exam tools. To connect Claude Code instead, declare the same command with the `claude-code` harness. [Bring your own agent](docs/kiro/bring-your-own-agent.md)

To check the browser grader against Node, build the site, install the Playwright Chromium browser, and run the browser checks. They exercise a complete T1 shift and a blank hand-in through the keyboard, then compare the downloaded trace with the independently graded final floppy.

```sh
npm run build --workspace @ghost-exam/site
npx --no-install playwright-core install chromium
npm run test:e2e --workspace @ghost-exam/site
```
