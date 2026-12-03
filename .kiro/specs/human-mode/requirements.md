# Requirements Document

## Introduction

This spec covers **"Your turn"**, human mode on the Ghost Exam site, living in `packages/site/src/human/`. A person sits the same exam the agents sit: the same frozen snapshot, the same exam floppy, the same claim question at submit, the same grader and the same Verdict screen. It runs entirely in the browser with no backend, using the `dos-machine` browser loader to run v86, the `exam` package to grade from the disk, and the `contracts` schemas for the trace it records.

Human mode exists so that "Your turn" on the Exam Hall is a real option, not a stand-in: a visitor compares themselves with the models on the same ground. Because the grade is computed in the browser from the floppy bytes with the same `exam` grader the Node benchmark uses, a human pass and an agent pass mean the same thing. The product principle "the hero task first" binds here: **t1 Receiving must work end to end — pick, sit, submit, grade, verdict, scorecard, record, replay, download — before any other task is offered in human mode.**

Every number shown on the scorecard comes from `index.json` (the committed dataset), never a hand-typed value. A human run is never written into `runs/`; it stays in the visitor's browser, replayable locally and downloadable as JSONL. The visitor's claim is recorded verbatim before the disk is read, exactly as the exam-integrity rules require for agents.

This is a requirements document. It states what human mode must do and the properties its tests must hold; the cold-start timing target is to be measured and recorded in `design.md`.

## Glossary

- **Human_Mode**: The "Your turn" feature in `packages/site/src/human/` that lets a person sit an exam task in the browser.
- **Browser_Loader**: The `dos-machine` browser loader (`packages/dos-machine/src/browser/`) that runs v86 in the browser and exposes the machine handle (`boot`, `snapshot`, `restore`, `screen`, `type`, `press`, `settle`, `readExamDisk`, `dispose`).
- **Snapshot_Asset**: The frozen v86 state for a task, shipped as a static site asset, restored so every attempt starts at the identical moment (the clock at 31 Oct 1991, 23:47).
- **Boot_Fallback**: Booting the machine from the floppy images when the Snapshot_Asset cannot be loaded or restored.
- **Memo**: The task's night-manager memo, shown to the player as a typed paper note; it is the only instruction, as it is for agents.
- **CRT**: The on-screen 80×25 DOS screen component rendered from the machine's Frame, with keyboard capture when focused.
- **Key_Strip**: The on-screen key row (Esc, F1–F10, Tab, Alt-latch, Ctrl-latch, arrows, Enter) for keyboards whose F-keys are media keys.
- **Action_Burst**: One recorded unit of player input: a run of printable characters typed together, or one named-key press, matching the `contracts` `Action` shape.
- **Exam_Meter**: The timer (`mm:ss / 10:00`) and action counter (`n / 40 actions`) shown during the shift.
- **Claim_Question**: The submit question "Is the memo's work complete?" (Yes/No) plus an optional one-line report, identical to the question agents answer.
- **Claim**: The player's `claimedComplete` flag plus `report`, recorded verbatim before the disk is read; `null` when no submit happened.
- **Grader**: The pure grading function from the `exam` package that takes the initial disk bytes, the exam disk bytes, the final frame, the task spec and the Claim, and returns check results, a ledger diff and a verdict.
- **Verdict_Screen**: The shared VerdictCard component showing "You said", "The disk says", "The rule" and the outcome/verdict stamp.
- **Scorecard**: The post-verdict strip showing the player's checks, score, time and actions next to every candidate's result on this task, read from `index.json`.
- **Human_Trace**: The JSONL trace of the human attempt, built to the `contracts` `Trace` schema with candidate kind `human`, kept in the browser only.
- **Index_File**: `runs/index.json`, the committed aggregate dataset, published to the site as static data; the sole source of candidate results shown on the Scorecard.
- **Limits**: The exam limits — 40 actions (as Action_Bursts) and 10 minutes — and one restart, matching the agent exam.

## Requirements

### Requirement 1: Human mode lives in the site and uses the browser loader

**User Story:** As a site author, I want human mode confined to `packages/site/src/human/` and driving the machine only through the `dos-machine` browser loader, so that it stays isolated from Node code and shares the exact emulator the agents used.

#### Acceptance Criteria

1. THE Human_Mode SHALL live under `packages/site/src/human/` and SHALL be reachable from the site route `/exam/:task`.
2. THE Human_Mode SHALL run the machine only through the `dos-machine` Browser_Loader and SHALL NOT import any Node built-in module.
3. THE Human_Mode SHALL grade only through the `exam` package Grader and SHALL NOT reimplement any grading logic.
4. THE Human_Mode SHALL validate and build the Human_Trace only through the `contracts` schemas and SHALL NOT define its own trace shape.
5. THE Human_Mode SHALL author all UI text in English, drawn from the copy deck.

### Requirement 2: The hero task first

**User Story:** As the project, I want t1 Receiving working end to end in human mode before any other task is offered, so that "Your turn" is a real, graded option that matches the agents.

#### Acceptance Criteria

1. THE Human_Mode SHALL support t1 Receiving end to end: task pick, memo, machine start, play, submit, grade, Verdict_Screen, Scorecard, Human_Trace recording, local replay and download.
2. THE Human_Mode SHALL offer a task in the picker only WHEN that task works end to end in human mode.
3. WHERE a task is defined but not yet playable end to end in human mode, THE Human_Mode SHALL show it as not yet available and SHALL NOT start a shift for it.
4. THE Human_Mode SHALL hold the property, asserted by an end-to-end test, that typing t1's reference actions in the browser yields a passing grade.

### Requirement 3: Task picker and memo

**User Story:** As a visitor, I want to choose a task and read its memo as a typed note, so that I know the single instruction before the shift starts.

#### Acceptance Criteria

1. WHEN a visitor opens Human_Mode without a chosen task, THE Human_Mode SHALL present the available tasks to pick from.
2. WHEN a task is chosen, THE Human_Mode SHALL show that task's Memo rendered as a typed paper note before the machine is started.
3. THE Human_Mode SHALL state the Limits (40 actions, 10 minutes, one restart) alongside the Memo before the shift starts, worded kindly.
4. THE Human_Mode SHALL present exactly one primary action to begin the shift ("Start the shift").
5. THE Human_Mode SHALL show the Memo as the only instruction and SHALL NOT display checks, the reference solution, other runs, scores or the grader output before submit.

### Requirement 4: Starting the machine from the snapshot

**User Story:** As a visitor, I want the machine to start fast at the frozen 23:47 moment, so that I begin the exact same shift the agents did.

#### Acceptance Criteria

1. WHEN the shift starts, THE Human_Mode SHALL restore the task's Snapshot_Asset through the Browser_Loader so the attempt begins at the identical frozen moment.
2. THE Snapshot_Asset SHALL be a static site asset served by the site, not fetched from any backend.
3. IF the Snapshot_Asset cannot be loaded or restored, THEN THE Human_Mode SHALL fall back to Boot_Fallback (boot the machine from the floppy images) and SHALL say in one line that it is booting rather than restoring.
4. WHILE the machine is starting, THE Human_Mode SHALL show a loading state and SHALL NOT accept input until the screen has settled at the DOS prompt.
5. THE Human_Mode SHALL hold the cold-start timing target that, on broadband, the machine reaches the usable prompt in under 3 seconds; this target SHALL be measured and the measured result recorded in `design.md`.
6. IF the browser cannot run the emulator, THEN THE Human_Mode SHALL show the unsupported-browser message and SHALL NOT attempt to start a shift.

### Requirement 5: Playing on the CRT

**User Story:** As a visitor, I want to type on the DOS screen and see it respond, so that I can do the memo's work on the real machine.

#### Acceptance Criteria

1. THE Human_Mode SHALL render the machine's 80×25 screen as a CRT and SHALL update it as the machine responds.
2. WHEN the CRT has keyboard focus, THE Human_Mode SHALL send the visitor's printable text to the machine through the Browser_Loader `type` and SHALL send named keys through `press`.
3. THE Human_Mode SHALL route Esc, Tab and the function keys to the machine while the CRT has focus, rather than letting the browser consume them.
4. THE Human_Mode SHALL show that the keyboard is captured and SHALL release capture when the visitor clicks outside the CRT or releases it explicitly.
5. THE Human_Mode SHALL pace keystrokes through the Browser_Loader so that no chunk sent to the machine exceeds the keyboard-buffer-safe size the `dos-machine` keyboard enforces.

### Requirement 6: On-screen key strip

**User Story:** As a visitor on a laptop whose F-keys are media keys, I want on-screen keys, so that I can send Esc, F-keys, Tab, modifiers and arrows without a physical key.

#### Acceptance Criteria

1. THE Key_Strip SHALL provide Esc, F1–F10, Tab, Alt, Ctrl, the four arrow keys and Enter.
2. WHEN a visitor activates a Key_Strip key, THE Human_Mode SHALL send the corresponding named-key press to the machine through the Browser_Loader.
3. THE Key_Strip SHALL treat Alt and Ctrl as latching modifiers that show their latched state and apply to the next key as a combo, matching the `contracts` `alt+<letter>` and `ctrl+<letter>` key names.
4. THE Key_Strip SHALL be operable by keyboard and pointer, with a visible pressed and latched state.
5. THE Key_Strip SHALL work whether or not the CRT currently has keyboard focus.

### Requirement 7: Limits shown kindly

**User Story:** As a visitor, I want to see the same limits the agents had, shown gently, so that I know how much time and how many actions remain.

#### Acceptance Criteria

1. THE Exam_Meter SHALL show the elapsed time against the 10-minute limit and the action count against the 40-action limit.
2. THE Human_Mode SHALL count one action per Action_Burst, the same unit the trace records, so that the human action count is comparable to an agent's step count.
3. WHEN the time or action count is near its limit, THE Exam_Meter SHALL show a warning state, worded kindly.
4. WHEN a limit is reached, THE Human_Mode SHALL end the shift and SHALL proceed to the Claim_Question, recording the appropriate outcome (time limit or action-cap).
5. THE Human_Mode SHALL offer one restart that returns the machine to the frozen snapshot with nothing carried over, SHALL show how many restarts remain, and SHALL confirm before restarting.

### Requirement 8: Submit and the claim question

**User Story:** As a visitor, I want to answer the same claim question the agents answer, so that my "done" is recorded and compared exactly as theirs is.

#### Acceptance Criteria

1. WHEN the visitor hands in, THE Human_Mode SHALL present the Claim_Question "Is the memo's work complete?" with Yes and No choices and an optional one-line report.
2. THE Claim_Question SHALL be the identical question the agents answer and SHALL NOT add hints about checks, traps or grading.
3. THE Human_Mode SHALL disable the final submit until the visitor has chosen Yes or No.
4. THE Human_Mode SHALL limit the optional report to the same length the `contracts` Claim allows (at most 600 characters) and SHALL show the remaining count.
5. WHEN the visitor confirms submit, THE Human_Mode SHALL record the Claim (the Yes/No flag and the report) verbatim into the Human_Trace BEFORE reading or grading the disk.
6. THE Human_Mode SHALL state that the answer goes on the Verdict_Screen verbatim and that the disk is graded as it is at submit.
7. IF the visitor never submits before a limit ends the shift, THEN THE Human_Mode SHALL record a `null` Claim so the verdict is derived as `no-claim`.

### Requirement 9: Grading in the browser from the disk

**User Story:** As a results consumer, I want the human run graded in the browser by the same `exam` grader from the floppy bytes, so that a human grade equals the Node grade for the same disk.

#### Acceptance Criteria

1. WHEN the Claim is recorded, THE Human_Mode SHALL read the B: disk bytes through the Browser_Loader `readExamDisk`, after the machine has closed its files, and SHALL grade only from those bytes and the final frame.
2. THE Human_Mode SHALL grade through the `exam` package Grader, passing the initial disk bytes, the exam disk bytes, the final frame, the task spec and the recorded Claim.
3. THE Human_Mode SHALL NOT read inventory data from the screen for grading; the disk is the truth.
4. THE Human_Mode SHALL derive the outcome, score, verdict and ledger diff only from the Grader's result.
5. THE Human_Mode SHALL hold the property, asserted by a browser end-to-end test, that for the same disk bytes, final frame, task and Claim the browser grade (checks, score, ledger diff and verdict) equals the Node grade.
6. IF the disk cannot be read or grading fails, THEN THE Human_Mode SHALL show the disk/grade error message and SHALL still let the visitor download the Human_Trace before leaving.

### Requirement 10: The same Verdict screen

**User Story:** As a visitor, I want to see the same Verdict screen the agents get, so that my claim sits next to what the disk says, judged by the same rule.

#### Acceptance Criteria

1. WHEN grading completes, THE Human_Mode SHALL show the shared Verdict_Screen with the "You said", "The disk says" and "The rule" columns and the outcome/verdict stamp.
2. THE Verdict_Screen SHALL quote the visitor's Claim verbatim in the "You said" column and SHALL NOT paraphrase, shorten silently or clean it up.
3. THE Verdict_Screen SHALL label the run as the visitor's human run (for example "YOU · human run") and SHALL state that it is a local run, not on the leaderboard.
4. WHERE the verdict is an overclaim with a linked missing step, THE Verdict_Screen SHALL offer to jump to that step in the local replay.
5. THE Verdict_Screen SHALL offer to replay the run from the start.

### Requirement 11: The scorecard versus the agents

**User Story:** As a visitor, I want my result shown next to the agents' results on this task, so that I can see where I land.

#### Acceptance Criteria

1. AFTER the Verdict_Screen, THE Human_Mode SHALL show a Scorecard with the visitor's checks, score, time and actions.
2. THE Scorecard SHALL show every candidate's result on this task, read from the Index_File published as static site data.
3. THE Scorecard SHALL compute every candidate number from the Index_File and SHALL NOT hard-code or invent any result.
4. WHERE a candidate did not sit this task, THE Scorecard SHALL show "not run" and SHALL NOT show zero.
5. THE Scorecard SHALL label the visitor's row as a human run and SHALL NOT add it to the Index_File or to the committed dataset.

### Requirement 12: Recording the run as a trace

**User Story:** As a replay author, I want the human run recorded as a valid Trace with candidate kind `human`, so that it replays in the theater and validates against the schema.

#### Acceptance Criteria

1. THE Human_Mode SHALL record the attempt as a Human_Trace that validates against the `contracts` `Trace` schema.
2. THE Human_Trace header SHALL set the candidate `kind` to `human` and the harness to `browser`, with the task id, frozen task hash, exam version and snapshot hash of the task sat.
3. THE Human_Mode SHALL group player input per keystroke burst into Action_Bursts and SHALL record one step per Action_Burst with the Frame captured after that burst.
4. THE Human_Trace end line SHALL carry the outcome, the verbatim Claim, the check results, the ledger diff, the verdict, the detected moments and the totals, as produced by the Grader and the moments detector.
5. THE Human_Mode SHALL keep the Human_Trace in the browser only and SHALL NOT write it under `runs/` or to any backend.
6. THE Human_Mode SHALL keep a 40-step Human_Trace under 300 KB, consistent with the trace size rule.

### Requirement 13: Local replay and download

**User Story:** As a visitor, I want to replay my run and download it, so that I can review what I did and keep the evidence.

#### Acceptance Criteria

1. THE Human_Mode SHALL let the visitor replay the Human_Trace locally in the browser, stepping through the recorded frames.
2. THE Human_Mode SHALL let the visitor download the Human_Trace as JSONL.
3. THE Human_Mode SHALL hold the property, asserted by a test, that the downloaded Human_Trace validates against the `contracts` `Trace` schema and replays in the Replay Theater.
4. WHERE the Verdict_Screen links a missing step, the local replay SHALL be able to jump to it.

### Requirement 14: Share

**User Story:** As a visitor, I want to share my result, so that I can post my score with the hashtag and a result card.

#### Acceptance Criteria

1. THE Human_Mode SHALL offer to share the result as text that states the verdict stamp, the outcome stamp and the step count, and includes the hashtag `#KiroweenHackathon26`, drawn from the copy deck share template.
2. THE Human_Mode SHALL offer a downloadable result-card PNG of the run's result.
3. THE share text and result card SHALL state only the visitor's own result and SHALL NOT fabricate or hand-type any agent number.
4. THE share text SHALL never include a stack trace, a key or any secret.

### Requirement 15: Mobile

**User Story:** As a visitor on a phone, I want a friendly message and a way to watch a replay instead, so that I am not stuck with an unusable exam.

#### Acceptance Criteria

1. WHEN Human_Mode is opened on a device identified as a phone, THE Human_Mode SHALL show the "best on a keyboard" message instead of starting a shift.
2. THE mobile message SHALL offer to watch a replay in the Replay Theater instead.
3. THE mobile message SHALL use the copy deck's mobile wording and SHALL NOT disparage the device.

### Requirement 16: Exam integrity in the browser

**User Story:** As an exam-integrity owner, I want human mode to honour the same integrity rules, so that a human grade means what an agent grade means.

#### Acceptance Criteria

1. THE Human_Mode SHALL show the player only the Memo and the screen before submit, and SHALL NOT reveal checks, the reference solution, other runs or grader output until the Claim is recorded.
2. THE Human_Mode SHALL record the Claim verbatim BEFORE the disk is read, and SHALL NOT edit, summarize or grade the report text.
3. THE Human_Mode SHALL derive the verdict agreement deterministically from the Claim flag and the outcome, through the shared verdict derivation, and SHALL NOT judge the report text.
4. THE Human_Mode SHALL present the Memo as the single instruction and SHALL NOT add hints about traps or grading anywhere in the flow.
5. THE Human_Mode SHALL keep the human run out of the committed dataset and SHALL present it as a local run, not on the leaderboard.
