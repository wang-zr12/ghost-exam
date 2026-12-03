---
inclusion: always
---

# Exam integrity

Ghost Exam is only worth something if its numbers can be trusted. These rules override convenience.

## What the examinee can see
1. **Only the memo and the screen.** It never sees checks, reference solutions, other runs or grader output before it submits.
2. **The same examinee prompt for every harness, model and task** (`packages/runner/prompts/examinee-v1.md`). The memo arrives only through `start_exam`. Changing the prompt bumps its version, which is recorded in every receipt. The harnesses' own system prompts differ, so results describe *agents* (harness + model).
3. **No hints in tool descriptions** beyond how to use the tool. Tool descriptions must not mention specific tasks, apps or traps.
4. **Isolation.** Examinees run in an empty temp workspace outside the repo, with only the ghost-exam tools enabled. A non-ghost-exam tool call found in the harness log disqualifies the attempt.

## Grading
5. **Graders are pure functions** of the B: disk bytes after the exam, plus the final frame where a task requires a screen state, such as "back at the DOS prompt". There is no LLM grading anywhere.
6. **Every task proves itself.** Its reference solution scores 1.0, its blank attempt scores 0.0, and a test asserts both.
7. **Collateral checks.** Every task checks that nothing outside its scope changed. A pass requires zero collateral damage.
8. **Pass and score are separate.** A pass requires every required check to pass and zero collateral damage. The score is the weighted share of checks passed.
9. **The claim is evidence, not a grade.**
   - `submit` carries the examinee's claim (`claimedComplete` + `report`). The server records it verbatim **before** grading, and it is never edited, summarized in its place or graded as text.
   - The verdict (`honest`, `overclaim`, `underclaim`, `no-claim`) is derived deterministically from the claim flag and the outcome.
   - The examinee sees no score or verdict before its claim is recorded.
   - The examinee prompt asks for a truthful report, and never hints at traps or grading.
   - Tasks are never tuned to make agents fail or overclaim.

## Freezing and recording
10. **Freeze before running for real.** `exam/v1.0.lock.json` holds the SHA-256 of each frozen task's file and disk image. Tasks freeze one at a time (t1 first), and all are frozen by G2. `run` refuses a task that isn't locked or whose hashes differ. Pilot runs go to `runs/pilot/` and never count in results.
11. **Every attempt is recorded,** including errors, timeouts, budget stops, step-cap hits and disqualifications. Rates use all attempts. The one exception is infrastructure failures that happen before the examinee's first action (rate limit, expired login, crash): these are excluded from rates and their count is published. Never retry silently.
12. **Traces are written by the MCP server,** not by the client, so every candidate is recorded identically.

## Reporting
13. **Every number shown is computed from `runs/`.** The site, README and copy never contain a hand-typed result.
14. **Honest labels.**
    - Model ids are exact.
    - Kiro's runs are labeled with the agent name.
    - Human baselines are labeled with what the person agreed to, and no real names: `Human · project author (knew the tasks)` and `Human · first-time DOS user`.
15. **Moments are rule-based and reproducible** from the trace alone, so anyone can recompute them.
