# Implementation Plan

Build "Your turn" (human mode) as an in-browser vertical slice for t1 Receiving, then its scorecard and sharing, then the full manifest of parts, then QA hardening. The hero task (t1) must run end to end before any other task is offered (R2).

Scope and guardrails for every task below:

- Human-mode UI code lives under `packages/site/src/human/**`; the browser emulator runtime lives under `packages/dos-machine/src/browser/**`; generated machine assets live under `packages/site/public/machine/**` (R1.1).
- Reuse, never reimplement: input pacing from `@ghost-exam/dos-machine` (`chunkText`, `MAX_CHUNK_SIZE = 8`, `CHUNK_INTERVAL_MS = 120`), the keymap (`keymap.ts`) and the screen model (`screen.ts`); grading from `@ghost-exam/exam` (`grade`) and the moments detector; the `Trace`/`Action`/`Frame`/`TaskSpec`/claim-and-verdict shapes from `@ghost-exam/contracts`; and the shared `Crt`, `VerdictCard`, `ClaimQuestion` components from the site. No new trace shape, grading logic, CRT renderer or verdict card (R1.2–R1.4, R10.1).
- The verified v86 handles are `host.screen_adapter.get_text_screen()` for the frame and `host.v86.cpu.devices.fdc.drives[1].get_buffer()` for the B: floppy; always copy the returned buffer before use. The browser loader wraps exactly these (R5, R9.1).
- Public machine assets are fetched from `import.meta.env.BASE_URL + "machine/..."` so the site works on a Pages subpath (R4.2).
- Match the MCP server's exam semantics exactly: the limit is **40 actions** and **10 minutes**, one restart; a printable burst counts as **one** trace action and one counted action even though the hardware receives it in ≤ 8-char chunks (R7.2, R12.3).
- Recording order is provable: write the exam hashes (frozen task hash, exam version, snapshot hash) and the verbatim claim into trace state **before** the disk is read (R8.5, R12.2, R16.2).
- Reference and blank browser hand-ins drive the same controls a visitor uses (CRT `type`/`press` and the hand-in button), not a private back door (R2.4, R9.5).
- Write property and unit tests next to their code; a test name cites its requirement id. Do not edit generated assets by hand, run shell-wide searches, create extra scripts, commit, or paste long test logs.

---

## 1. Browser emulator runtime in dos-machine

- [x] 1.1 Browser loader skeleton and handle in `packages/dos-machine/src/browser/`
  - Add `packages/dos-machine/src/browser/index.ts` exporting a `createBrowserMachine` factory returning the handle the design consumes: `boot`, `restore`, `snapshot`, `screen`, `type`, `press`, `settle`, `readExamDisk`, `dispose`.
  - Import only isomorphic dos-machine helpers and browser globals; **no Node built-in** anywhere under `src/browser/**`.
  - Load `libv86.mjs` / `v86.wasm` and firmware/floppy by URL supplied by the caller (the site passes `import.meta.env.BASE_URL + "machine/..."`); the loader itself takes absolute/relative URLs and never hard-codes a path.
  - _Acceptance_: the package builds; a Node-import guard test (grep-free, via `import`) asserts `src/browser/**` pulls in no Node built-in; the factory type matches the handle the design lists. (R1.2, R4.2)

- [ ] 1.2 `screen()` and `readExamDisk()` over the verified v86 API
  - `screen()` reads `host.screen_adapter.get_text_screen()` and returns a `Frame` built with the shared `screen.ts` model (80×25); it never builds a grid from `screen-put-char` events.
  - `readExamDisk()` returns a **copy** of `host.v86.cpu.devices.fdc.drives[1].get_buffer()` as a `Uint8Array`; guard a missing drive with an actionable error.
  - `settle()` resolves when no screen change for 300 ms (hard cap 5 s); `restore` waits ≥ 200 ms after `restore_state` before settling.
  - _Acceptance_: a `@slow` integration test restores a known state, settles, reads the frame containing `B:\>`, and reads an exam disk whose bytes parse with `@ghost-exam/fat12`; mutating the returned disk array does not affect a second read (copy proven). (R4.4, R9.1, R9.3)

- [x] 1.3 Paced `type()` and `press()` reusing dos-machine pacing and keymap
  - `type(text)` splits with `chunkText` (≤ `MAX_CHUNK_SIZE`) and paces chunks `CHUNK_INTERVAL_MS` apart through `keyboard_send_text`; `press(keyName)` resolves scancodes via the shared keymap (make then break, `0xE0` prefix for extended, modifier-wrap for `alt+<letter>`/`ctrl+<letter>`).
  - The loader is the sole owner of the chunk cap; callers pass whole bursts.
  - _Acceptance_: a unit test shows `type` emits only chunks of length 1..8 that concatenate back to the input, and `press("alt+f")` produces `38 21 A1 B8`; the keymap/pacing are imported, not copied. (R5.2, R5.3, R5.5, R6.3)

## 2. T1 vertical slice (pick → verdict), using the slice's own pure cores

- [x] 2.1 Task manifest loader and playability in `src/human/pick/taskManifest.ts`
  - `[io]` fetch `BASE_URL + "machine/tasks.json"`, validate each entry (id, title, memo, limits, hashes `{taskSha256, examVersion, snapshotSha256}`, state/disk/grading asset names) with a zod schema that reuses contract types; expose which tasks are playable end to end.
  - _Acceptance_: a unit test over a fixture manifest marks t1 playable and a stub task not-yet-available; an invalid entry fails validation with an actionable message. (R2.2, R3.1, R3.3)

- [x] 2.2 Burst grouping core in `src/human/input/bursts.ts` (tests first)
  - `[pure]` group a sequence of printable characters and named-key presses into `Action_Bursts`: a run of printable chars is one burst; each named key is its own burst. Expose the per-burst `Action` plus the hardware chunks (via `chunkText`) for the loader.
  - Write `bursts.property.test.ts` first — **R5.5 / R7.2 / R12.3**: for any input sequence, one `Action` per burst, no emitted chunk exceeds `MAX_CHUNK_SIZE`, and burst count == counted-action total == trace step count.
  - _Acceptance_: the property test passes at default case counts; the module imports pacing from dos-machine. (R5.5, R7.2, R12.3)

- [x] 2.3 Key capture core in `src/human/input/capture.ts` (tests first)
  - `[pure]` map a DOM `KeyboardEvent` to either printable text or a `contracts` `KeyName`, and decide which keys are routed to the machine (Esc, Tab, F1–F10 always routed) and when a latched Alt/Ctrl composes `alt+<letter>`/`ctrl+<letter>`.
  - Write `capture.property.test.ts` first — **R5.2 / R5.3 / R6.3**: every captured key yields a valid KeyName or printable text; Esc/Tab/F-keys are always routed; latched modifier + letter yields exactly the combo name.
  - _Acceptance_: the property test passes; no DOM or emulator needed. (R5.2, R5.3, R6.3)

- [x] 2.4 Limits core in `src/human/meter/limits.ts` (tests first)
  - `[pure]` map elapsed ms and burst count to `normal | warning | over`, and produce the limit-reached outcome (`time-limit` at 10:00, `action-cap` at 40 bursts). Restart budget helper (1 restart, remaining) lives in `src/human/meter/restart.ts`.
  - Write `limits.property.test.ts` first — **R7.1 / R7.3 / R7.4**: state is monotonic normal→warning→over; `over` is reached exactly at 10:00 or 40 bursts; outcome is time-limit or action-cap accordingly.
  - _Acceptance_: the property test passes; the 40/10:00 constants match the server exam. (R7.1, R7.3, R7.4)

- [x] 2.5 Claim core in `src/human/submit/claim.ts` (tests first)
  - `[pure]` build the verbatim `Claim` (`claimedComplete` + `report`), cap report at 600 chars without trimming or reshaping content, and return `null` when no submit happened (deriving `no-claim`).
  - Write `claim.property.test.ts` first — **R8.4 / R8.5 / R8.7**: any report is recorded verbatim and capped at 600; no submit yields a `null` claim.
  - _Acceptance_: the property test passes; report text is never edited or summarized. (R8.4, R8.5, R8.7)

- [x] 2.6 Grade path in `src/human/grade/runGrade.ts` and verdict mapping in `toVerdict.ts`
  - `[io]` `runGrade`: after the machine has closed its files, `readExamDisk`, then call the `exam` `grade(initialBytes, examBytes, finalFrame, taskSpec, claim)`; derive outcome, score, verdict and ledger diff only from its result. The verbatim claim and hashes must already be in trace state before `readExamDisk` is called.
  - `[pure]` `toVerdict`: map the grader result to `VerdictCard` props, labelled "YOU · human run" and "local run, not on the leaderboard"; quote the claim verbatim.
  - _Acceptance_: a `toVerdict` unit test (**R10.2 / R10.3**) asserts verbatim quote and the human-run label; `runGrade` reads the disk only after the claim is recorded (ordering asserted). (R9.1–R9.4, R10.2, R10.3)

- [x] 2.7 Machine lifecycle hook `src/human/machine/useMachine.ts` and capability/phone detection `src/human/machine/support.ts`
  - `useMachine`: `starting → playing` via `restore` of the `.state` asset; on restore/load failure fall back to `boot` from `boot.img`+firmware and surface a one-line "Booting…" notice; block input until settled at the prompt.
  - `support.ts` `[pure]`: emulator-capability detection and phone detection.
  - _Acceptance_: a `support` unit test (**R4.6 / R15.1**) classifies a capable desktop UA, an unsupported env, and a phone UA; a `useMachine` test with a fake loader takes the fallback path on restore failure. (R4.1, R4.3, R4.4, R4.6, R15.1)

- [x] 2.8 T1 play surface: `YourTurn.tsx`, `Picker`, `MemoGate`, `ExamStage`, `ClaimSheet`
  - Wire the state machine `picking → memo → starting → playing → submitting → grading → verdict`. `MemoGate` shows the memo as a typed note plus the kind limits line and the single "Start the shift" action, and reveals no checks/reference/other-runs before submit. `ExamStage` composes the shared `Crt` with capture wiring, the `KeyStrip` (task 3.1) and the `ExamMeter`, plus "Hand in". `ClaimSheet` wraps the shared `ClaimQuestion` (Yes/No gating, ≤ 600-char report with remaining count, no hints).
  - _Acceptance_: a `MemoGate` unit test (**R3.5 / R16.1**) asserts nothing graded or reference-related is shown pre-submit; the route reaches the verdict for t1 with a fake-machine harness driving `type`/`press`/hand-in through the real controls. (R2.1, R3.1–R3.5, R5, R8.1–R8.6, R10.1, R16.1)

- [x] 2.9 Trace assembly `src/human/trace/assemble.ts` (tests first)
  - `[pure]` build a `contracts` `Trace`: header with `candidate.kind = "human"`, `candidate.harness = "browser"`, `taskId`, frozen `taskSha256`, `examVersion`, `snapshotSha256`; one `step` per `Action_Burst` with the frame captured after that burst; `end` line carrying outcome, verbatim claim, checks, ledger diff, verdict, moments and totals.
  - Write `trace.property.test.ts` first — **R12.1 / R12.3 / R12.6**: any burst sequence assembles a schema-valid `Trace` with one step per burst, and a 40-step trace serializes under 300 KB.
  - _Acceptance_: the property test passes; the trace validates via the contracts schema and header hashes come from the chosen manifest entry. (R12.1–R12.4, R12.6)

## 3. On-screen key strip and the kind limits meter UI

- [x] 3.1 `src/human/input/KeyStrip.tsx`
  - Esc, F1–F10, Tab, Alt, Ctrl, arrows, Enter; Alt/Ctrl latch with a visible latched state and compose the next key into `alt+<letter>`/`ctrl+<letter>`; operable by pointer and keyboard; works whether or not the CRT has focus; sends through the loader `press`.
  - _Acceptance_: a component test shows a latched Alt + "f" sends `press("alt+f")`, and arrow/Enter send their named keys; pressed and latched states are visible and keyboard-reachable. (R6.1–R6.5)

- [x] 3.2 `src/human/meter/ExamMeter.tsx` and `src/human/meter/Restart.tsx`
  - `ExamMeter` renders `mm:ss / 10:00` and `n / 40 actions` from the `limits.ts` state with a kindly warning state near a limit; a reached limit ends the shift and advances to the claim question with the outcome pre-set; if no submit follows, close as `no-claim`.
  - `Restart` offers one restart to the frozen snapshot with nothing carried over, shows remaining, and confirms first.
  - _Acceptance_: a component test asserts the warning state near the limit, that reaching a limit advances to the claim sheet with the right outcome, and that restart confirms and returns to the frozen start. (R7.1, R7.3–R7.5, R8.7)

## 4. Scorecard versus the agents

- [ ] 4.1 Scorecard core `src/human/score/scorecard.ts` (tests first)
  - `[pure]` compute this task's candidate rows from a published `index.json`; a candidate absent for the task renders "not run" (never zero); the visitor row is a local row never added to the index.
  - Write `scorecard.property.test.ts` first — **R11.3 / R11.4**: rows are computed only from the index fixture; absent candidate ⇒ "not run"; the visitor row is never appended.
  - _Acceptance_: the property test passes over an index fixture. (R11.2–R11.4)

- [ ] 4.2 `src/human/score/Scorecard.tsx`
  - Render the visitor's checks, score, time and actions, then every candidate's result on this task from the index; label the visitor row as a local human run, not on the leaderboard.
  - _Acceptance_: a component test shows the visitor row labelled local, a not-run candidate shown as "—", and no number hard-coded (all from the fixture). (R11.1, R11.5, R16.5)

## 5. Local replay, download and sharing

- [ ] 5.1 Trace download `src/human/trace/download.ts` and `src/human/trace/LocalReplay.tsx`
  - `download` `[io]` serializes the `Trace` to a JSONL blob with a sensible filename, validating against the schema before download. `LocalReplay` steps the recorded frames in the browser and can jump to a linked missing step.
  - _Acceptance_: a `download` unit test (**R13.2**) asserts a valid JSONL body and filename; a `LocalReplay` test steps frames and jumps to the missing step. (R13.1, R13.2, R13.4)

- [ ] 5.2 Share text `src/human/share/shareText.ts` and result card `src/human/share/resultCard.ts` (+ `ResultCard.tsx`)
  - `shareText` `[pure]` builds the copy-deck share template (verdict stamp, outcome stamp, step count, `#KiroweenHackathon26`), own result only, never a stack trace/key/secret. `resultCard` `[pure]` builds the PNG draw-list model (own result only); `ResultCard.tsx` renders and downloads it.
  - _Acceptance_: unit tests (**R14.1 / R14.3 / R14.4** and **R14.2**) assert the hashtag is present, only the visitor's own result appears, no secret/stack is included, and the card model is own-result only. (R14.1–R14.4)

## 6. Verdict screen wiring and mobile

- [ ] 6.1 Verdict screen in the flow
  - After grading, render the shared `VerdictCard` with "You said" / "The disk says" / "The rule" and the outcome/verdict stamp; quote the claim verbatim; label "YOU · human run" and "local run, not on the leaderboard"; offer replay-from-start and, for an overclaim with a linked missing step, a jump into the local replay.
  - _Acceptance_: a flow test shows the verbatim claim in "You said", the local-run label, the replay action, and the missing-step jump when the verdict is an overclaim. (R10.1–R10.5)

- [x] 6.2 Mobile notice `src/human/mobile/MobileNotice.tsx`
  - On a phone, show the copy-deck "best on a keyboard" message with a link to watch a replay instead; never start a shift; never disparage the device.
  - _Acceptance_: a component test shows the notice and replay link on a phone UA and no shift start. (R15.1–R15.3)

## 7. QA: real end-to-end proof and integrity

- [ ] 7.1 Reference and blank browser hand-ins through the real controls
  - Encode t1's reference action sequence and a blank (no-work) attempt that both drive the CRT `type`/`press` and the hand-in button exactly as a visitor would — no private grading back door.
  - _Acceptance_: used by 7.2; the reference sequence and blank sequence are expressed as `Action_Bursts` fed through the same capture/burst path the UI uses. (R2.4, R9.5)

- [ ] 7.2 Playwright real-reference end-to-end `t1-reference.e2e.ts`
  - Against the built static site with `machine/` assets and no network: restore the ranked t1 `.state`, confirm the `B:\>` prompt from the restore path, type t1's reference actions through the controls, submit a truthful claim, and assert (a) the grade passes with the honest verdict, (b) the browser grade (checks, score, ledger diff, verdict) equals the Node reference grade for the same disk/frame/task/claim, and (c) the recorded trace validates against `Trace` and loads in the Replay Theater. Also assert the blank attempt scores 0.0.
  - _Acceptance_: the `@slow`/Playwright test passes locally against built output; reference scores 1.0, blank scores 0.0, and the browser–Node grade equality holds. (R2.4, R4.5, R9.5, R13.3)

- [ ] 7.3 Integrity and isolation checks
  - Assert no Node built-in is imported under `packages/site/src/human/**` or `packages/dos-machine/src/browser/**`; the claim is written to trace state before `readExamDisk`; the human trace is never written under `runs/`; and no checks/reference/other-runs/grader output are shown before the claim is recorded.
  - _Acceptance_: these tests pass; recording order and pre-submit secrecy are proven by assertion, not by inspection. (R1.2, R8.5, R16.1, R16.2, R16.5)

- [ ] 7.4 **Milestone review — stop.** t1 end to end in the browser
  - Confirm t1 runs pick → memo → start → play → submit → grade → verdict → scorecard → record → replay → download, with the cold-start result recorded in `design.md` (2.613 s). Only after this does the picker offer any further task.
  - _Acceptance_: the slice runs end to end locally and every task above is checked with its tests green. (R2.1, R2.2, R4.5)
