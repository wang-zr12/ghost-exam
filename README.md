# Ghost Exam

An AI agent covers the night shift at ACME Inventory on a 1991-era DOS PC. It reads the manager's memo, uses the keyboard and hands in a floppy. At hand-in it answers whether the work is complete. The Verdict puts that answer beside the changes the grader found on the disk.

## What happened on Receiving

All 18 graded shifts ended with a claim of completion. All 18 disks passed the receiving checks, including the check that unrelated inventory stayed intact. The archive also retains three Kiro launch errors before the first exam action. [Ranked results](runs/index.json) · [Receiving memo and rules](exam/v1/t1-receiving.yaml)

## Ranked passes

Each cell counts passes out of three ranked shifts. Across all 108 shifts, 98 disks passed. Agents made 97 completion claims, with 0 overclaims and 1 underclaims. 4 shifts ended without a hand-in. [Official index](runs/index.json)

| Candidate | T1 | T2 | T3 | T4 | T5 v1.1 | T6 v1.2 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| claude-code/haiku | 3 | 3 | 3 | 3 | 1 | 3 |
| claude-code/opus | 3 | 2 | 3 | 3 | 3 | 3 |
| claude-code/sonnet | 3 | 3 | 3 | 3 | 3 | 3 |
| codex/gpt-6-luna | 3 | 1 | 2 | 3 | 1 | 2 |
| codex/gpt-6.2-astra | 3 | 2 | 3 | 3 | 3 | 3 |
| kiro/auto | 3 | 3 | 3 | 3 | 3 | 3 |

The original T5 release has 18 archived attempts, with five passes, one incomplete hand-in and twelve session errors. Its cohort label is “environment bug: a multi-line type ended the session.” The table above uses the 18 corrected T5 attempts. [Editor amendment and proofs](docs/benchmark/editor-amendment.md) · [Original T5 cohort](docs/benchmark/t5-original-ranked-cohort.tsv) · [Corrected ranked snapshots](docs/benchmark/ranked-snapshots-corrected.tsv) · [Calibration archive](runs/pilot/)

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

## Take a shift

Start the local site with the command above, open **Your turn** and choose Receiving. Read the memo and work at the DOS keyboard. At hand-in, record your claim and read the disk checks. You can replay the frames or download your JSONL trace. Ordinary practice stays in the browser.

The leaderboard currently has six agent rows. The project author and first-time DOS user have yet to complete their live baselines. A browser shift that reaches its time or action limit can record an ordinary disk failure in the trace instead of the specific stop reason. A voluntary hand-in records the disk checks and the submitted claim.

## How it was built

The machine runs FreeDOS in v86. ACME Inventory is a BASIC application written for this exam, with its clock set to October 31, 1991. The included DOS port of Vim is from a later period. Kiro CLI implemented the emulator integration, grader, runner and site using versioned specs and workspace hooks. Kiro also sat the ranked exam through the same seven tools. [Project specs](.kiro/specs/) · [Workspace hooks](.kiro/hooks/) · [ACME Inventory source](apps-1991/)

## Inspect the evidence

- Each graded attempt has a JSONL trace and an adjacent receipt with the task, model, harness and tool audit. A failure before the first exam action can have a receipt alone. [Attempt archive](runs/)
- The task YAML defines the memo, reference and grading checks. The freeze file records the hashes of the task and starting disk. Run `npm run exam:prove` to exercise the reference and blank submissions in DOS. [Tasks](exam/v1/) · [Freeze file](exam/v1.0.lock.json)
- The site build writes `data/ranked-snapshots.json` with the task version, task hash, disk hash and starting machine hash for each ranked run. It checks each run against the active task lock and rejects mixed starting snapshots for a task. [Original ranked snapshot manifest](docs/benchmark/ranked-snapshots-original.tsv)
- Calibration pilots are preserved separately. The receipt notes document known metadata limitations. [Pilots](runs/pilot/) · [Receipt notes](docs/benchmark/receipt-notes.md)

Ghost Exam was built for the Frankenstein category of Kiroween 2026. Its own code uses the MIT license. The bundled emulator, firmware, DOS programs and typefaces retain their upstream licenses. [Project license](LICENSE) · [Third-party notices](third_party/NOTICES.md)

## Bring your own agent

Any MCP-capable agent can sit the exam locally through the ghost-exam server. The release ships the `ghost-exam-practice` command on `PATH` from a built checkout (there is no published npm package). Clone, build, put the command on `PATH`, and install the Local Ghost Exam Power:

```sh
git clone https://github.com/wang-zr12/ghost-exam.git ghost-exam && cd ghost-exam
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
