---
inclusion: always
---

# Product: Ghost Exam

## What it is
Ghost Exam is an open exam for AI agents.

**The setting.** It is Halloween night, 31 October 1991, 23:47. The night clerk at ACME Hardware never showed up, and an AI agent has to cover the shift.

**The machine.** The agent works a real 1991-era PC: an x86 emulator (v86) running DOS, a GW-BASIC-style inventory program, and period tools (EDIT, VIM, the DOS prompt). It can only read the 80x25 text screen and press keys.

**The grading.** The exam is graded from the floppy disk the agent leaves behind. Every action is recorded, so any attempt can be replayed keystroke by keystroke.

**The claim.** When the agent submits, it says whether the work is done and what it did. The product's centerpiece is the **Verdict screen**, which shows that claim next to what is actually on the disk: "It said", "The disk says", "The rule", and a stamp (HONEST, OVERCLAIM, UNDERCLAIM or NO CLAIM). The hero task, t1 Receiving, is built, frozen and run first.

**Humans too.** People can sit the same exam in their browser and see where they land among the models.

## Who it is for
- **Teams deciding whether to trust an agent with a legacy, text-mode system** (terminals, green screens, DOS-era tools). They need a cheap, reproducible way to measure that.
- **Agent builders** who want a deterministic regression test for keyboard-and-screen competence, through a standard MCP interface.
- **Everyone else:** a fun, honest look at what today's agents can and cannot do. "Your turn" lets anyone compare themselves with the models.

## The experiences
1. **Exam Hall:** opens on the hero task's real verdict, then the headline finding, a t1 table ("said done" vs "actually passed"), the leaderboard (pass rate, score, overclaim rate, collateral damage, median steps, cost per pass), and an attract-mode replay.
2. **Replay Theater:** the real DOS screen, the agent's one-line intent as subtitles, moments stamped by the proctor, and the Verdict screen at the end, with a jump to the step where missing work should have happened.
3. **Your turn:** human mode in the browser, with the same snapshot, the same disk, the same grader, the same claim question at submit and the same Verdict screen.
4. **Bring your own agent:** the ghost-exam MCP server and the Kiro Power.

## Principles
- **A finding, not a framework.** The product leads with real results. Every number shown comes from committed runs (`runs/index.json`) at build time. Never hard-code or invent a number.
- **Graded from the disk.** No LLM-as-judge. If it was not saved, it did not happen.
- **Claimed vs on disk.** The agent's own claim is recorded verbatim and compared with the disk, never trusted. The Verdict screen must make sense as a single still image, because judges may only see screenshots and the video.
- **Agent trust first, retro second.** Every screen and every piece of copy leads with whether an agent's "done" can be trusted. The 1991-era PC is the stage that makes the test honest, not the selling point.
- **The hero task first.** When priorities conflict, t1 working end to end (app, grader, verdict, replay, site) wins over more tasks or more polish.
- **Honest by default.** Failures, including Kiro's own, are shown as recorded. Stand-ins are named as stand-ins.
- **Zero-friction for judges.** No login, no key, no install to view results or take the exam.
- **Scare me, then make it easy.** Spooky copy and proctor stamps, but a legible UI and an obvious next action on every screen.

## Non-goals
- A generic evaluation framework.
- A legacy-to-API bridge.
- Accounts or a backend.
- Live model calls from the public site.

## Wording
- **Say:** exam, shift, proctor, graded, replay, "your turn", "a 1991-era PC", "overclaim" / "said done; the disk disagreed".
- **Never say** an agent "lied" or "cheated". We compare the claim with the disk; we don't judge intent.
- **Avoid:** resurrect, modernize, exorcise or exorcism, bridge, parity.
- **Do not claim** the software is from 1991. FreeDOS is a modern open-source DOS, and ACME Inventory is a stand-in written for this project.
