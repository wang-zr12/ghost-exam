# Authorship and release operations

Kiro CLI built the emulator integration, FAT12 support, grader, original exam server and runner, React application, and Power. Claude supplied the design, copy, and pitch. Codex help operate the builders, verified the releases, conducted the benchmark and integrated the work. The commits share the project account. The entries below identify direct Codex contributions, including amendments to Kiro-authored files.

## Claude polish v1

Claude, the design agent, made a small polish pass directly in the site after the user asked it to stop routing minor changes through Codex. It gave the agents one shared ghost mark (the intro outline) on each hand-in signature, on each agent row of the floppy grid, and beside the home terminal. The intro ghost now looks at the screen while it types and at the viewer when it hands in, and the lineup fades out before the floppy finale. After a guess, the game scrolls the drive, then the verdict or the underclaim illustration, into view. The home terminal label now names the same store as the memo (ACME HARDWARE). The share image is now a 1200×630 card rendered from the intro artwork, with the title and the question. On the end-of-shift sheet, "Keep working" now uses paper ink; it had inherited the dark-screen colors and was unreadable on paper. No report, check, count or trace changed.

- `packages/site/src/proctor/GhostMark.tsx`
- `packages/site/src/proctor/Proctor.tsx`
- `packages/site/src/routes/NightShift.tsx`
- `packages/site/src/routes/NightShift.css`
- `packages/site/src/intro/scene.html`
- `packages/site/src/intro/scene.css`
- `packages/site/src/intro/runtime.ts`
- `packages/site/public/social/ghost-exam-1200x630.png`
- `packages/site/vite.config.ts` (share image path)
- `packages/site/index.html` (share image size)
- `packages/site/src/human/submit/claim.css` (paper ink for "Keep working" and focus rings on the end-of-shift sheet)
- `packages/site/src/verdict/ledgerRows.ts`, `ledger-rows.test.ts` and the Verdict snapshots (a memo item counts as on the disk when a changed record carries it, so T2 price corrections no longer show as missing; the count reads "memo items on disk")
- `packages/site/src/copy.ts` (the count label; the featured-pass eyebrow)
- `packages/site/src/data/format.ts` and `format.test.ts` (sub-cent costs show as "<$0.01")
- `packages/site/src/routes/aboutBody.ts` (the frozen-task, rerun and difficulty lines now name the T5 and T6 versioned fixes)
- `README.md` (the no-hand-in count, the two step-capped shifts that passed every disk check, and the Kiro and spec wording)
- `packages/site/src/sound/engine.ts`, `engine.test.ts` and `SoundToggle.tsx` (synthesized rain, drone, thunder, key ticks and beeps; on by default, started by the first gesture)
- `packages/site/src/intro/runtime.ts`, `scene.html` and `scene.css` (the intro's sound switch and its thunder, ticks and DONE beep)
- `packages/site/src/proctor/Proctor.tsx` (the shared switch and beeps replace the local one)
- `packages/site/src/shell/TopNav.tsx` and `TopNav.css` (the sound switch in the navigation)
- `packages/site/src/sound/engine.ts` again, and `packages/site/src/sound/assets/` (recorded thunder and rain for the intro, an original music loop for pages; the synthesized rain-and-drone bed is gone)
- `packages/site/src/intro/runtime.ts` again (thunder with the flash, rain that fades after the camera pulls back, music from the title card)
- `third_party/NOTICES.md` (credits for the two Wikimedia Commons recordings)
- `packages/site/src/intro/runtime.ts`, `scene.html` and `scene.css` again (a "Begin the night shift" gate, so the first click starts the sound and the intro together)

## Intro 03

Claude authored the Intro 03 artwork, story, camera, captions and timing. After the four user play-test repairs, Codex ported that reference into a first-visit modal with scoped scene styles, storage, skip/replay, keyboard/focus handling, reduced motion and complete timer cleanup. The agent labels and counts use the active index projection, and the illustrated CRT uses the public application's actual menu lines. Codex changed the caption to say each agent was asked whether the work was done, preserving the fact that some shifts have no answer. The scene illustrates the premise; it is not a recorded exam attempt and shows no disk result or pass count.

- `packages/site/src/intro/IntroDialog.tsx`
- `packages/site/src/intro/runtime.ts`
- `packages/site/src/intro/intro.css`
- `packages/site/src/intro/scene.css` (adapted Claude styles)
- `packages/site/src/intro/scene.html` (adapted Claude artwork)
- `packages/site/src/proctor/data.ts`
- `packages/site/src/routes/NightShift.tsx`
- `packages/site/src/routes/NightShift.css`
- `packages/site/src/shell/Footer.tsx`
- `scripts/build-proctor-data.ts`

## User play-test repairs

Codex separated human keyboard delivery from action accounting: each character is delivered immediately on the paced FIFO, the screen refreshes during typing, and each completed typing run is recorded once. Regression controls verify visible echo before Enter and no duplicate delivery at trace boundaries. Codex then kept the full public memo throughout loading and beside the running machine, made it collapsible at narrow widths, fit the screen to its available space, and added persistent English-input instructions that are announced again on IME composition. Codex added static social metadata and a three-sentence no-script summary whose counts are rendered at build time from the active ranked index, using the captured g3 image. Codex then added the verbatim YAML manager memo to each proctor round, paired it with the unchanged agent report, added the user-supplied rule line, and showed the full memo on both sets of chore cards.

- `packages/site/src/human/machine/ExamStage.tsx`
- `packages/site/src/human/machine/examstage-queue.test.tsx`
- `packages/site/src/human/machine/stage.css`
- `packages/site/src/human/pick/ShiftMemo.tsx`
- `packages/site/src/human/YourTurn.tsx`
- `packages/site/src/human/yourturn.css`
- `packages/site/src/human/yourturn-flow.test.tsx`
- `packages/site/index.html`
- `packages/site/vite.config.ts`
- `packages/site/public/social/g3-hall-1600x900.png` (existing captured asset)
- `packages/site/src/proctor/data.ts`
- `packages/site/src/proctor/Proctor.tsx`
- `packages/site/src/routes/NightShift.tsx`
- `packages/site/src/routes/NightShift.css`
- `packages/site/src/human/pick/Picker.tsx`
- `packages/site/src/human/pick/pick.css`
- `scripts/build-proctor-data.ts`

## Redesign 02

At the user's direction, after Kiro spending stopped, Codex implemented Claude's Redesign 02: the question hero and typed real memo, five selected verbatim hand-ins with disk checks and a player score, the trace-derived letter scroll illustration, all active ranked shifts as replayable floppies, and six chore memos. Codex moved the existing Hall tables to `/results`, retained the original-cohort amendment, added static HTML entry points for the named routes and every active replay, and verified desktop, mobile, keyboard and reduced-motion behavior. Reports, checks and screen rows are projected from the recorded traces; counts are computed from the committed ranked index. The optional persistent human-result stamps were not added.

- `.kiro/steering/design-system.md` (Redesign 02 addendum)
- `packages/site/package.json`
- `packages/site/src/App.tsx`
- `packages/site/src/app.test.tsx`
- `packages/site/src/human/pick/Picker.tsx`
- `packages/site/src/human/pick/pick.css`
- `packages/site/src/proctor/data.ts`
- `packages/site/src/proctor/Proctor.tsx`
- `packages/site/src/routes/Hall.css`
- `packages/site/src/routes/Hall.tsx`
- `packages/site/src/routes/NightShift.css`
- `packages/site/src/routes/NightShift.tsx`
- `packages/site/src/shell/TopNav.tsx`
- `packages/site/vite.config.ts`
- `scripts/build-proctor-data.ts`

## Final implementation and documentation

After the operator stopped Kiro spending, Codex completed the human limit work in progress. Kiro had begun threading a limit field through the grading and trace types. Codex retained the disk verdict and score, recorded the stop reason separately, and completed the claim and replay wiring. Codex also implemented or amended the following release files, including browser controls, human intake, file evidence, layout, checks, and documentation. The DOS-machine design and task checklist describe the shipped implementation retrospectively. Claude supplied the README story. Codex subsequently repaired browser keyboard delivery inside full-screen DOS editors and verified reference and blank shifts against the browser disks.

- `.kiro/specs/dos-machine/design.md`
- `.kiro/specs/dos-machine/tasks.md`
- `README.md`
- `docs/benchmark/human-baselines.md`
- `docs/kiro/codex-authorship.md`
- `packages/dos-machine/src/browser/index.ts`
- `packages/dos-machine/test/browser-loader.test.ts`
- `packages/runner/src/index/aggregate.ts`
- `packages/runner/src/index/humanBaseline.ts`
- `packages/runner/src/index/load.ts`
- `packages/runner/src/index/types.ts`
- `packages/runner/test/human-baseline.test.ts`
- `packages/site/src/data/replays.ts`
- `packages/site/src/data/types.ts`
- `packages/site/src/human/YourTurn.tsx`
- `packages/site/src/human/grade/limitReason.ts`
- `packages/site/src/human/grade/toVerdict.ts`
- `packages/site/src/human/machine/ExamStage.tsx`
- `packages/site/src/human/machine/examstage-queue.test.tsx`
- `packages/site/src/human/meter/Restart.tsx`
- `packages/site/src/human/score/HumanShare.test.tsx`
- `packages/site/src/human/score/HumanShare.tsx`
- `packages/site/src/human/score/scorecard.css`
- `packages/site/src/human/trace/assemble.ts`
- `packages/site/src/human/trace/assembleHumanTrace.ts`
- `packages/site/src/replay/ReplayView.tsx`
- `packages/site/src/replay/replay.css`
- `packages/site/src/replay/runModel.ts`
- `packages/site/src/routes/Byo.tsx`
- `packages/site/src/routes/byoBody.ts`
- `packages/site/src/verdict/DiskSays.tsx`
- `packages/site/src/verdict/VerdictCard.tsx`
- `packages/site/src/verdict/ledgerRows.ts`
- `packages/site/src/verdict/model.ts`
- `packages/site/src/verdict/summary.ts`
- `packages/site/src/verdict/verdict.css`
- `scripts/build-replay-data.ts`
- `scripts/check-human-shift.mjs`
- `scripts/import-human-baseline.ts`

## Editor amendment and release fixtures

Codex implemented the recoverable printable-text validation on the existing editor input path and updated its regression controls. The two task YAML amendments version the environment. Kiro authored the ordinary Vim save repair. The original task memos, checks, and recorded attempts were preserved.

- `exam/v1/t5-reorder.yaml`
- `exam/v1/t6-letter.yaml`
- `packages/dos-machine/test/machine.slow.test.ts`
- `packages/exam/test/prove-runner.slow.test.ts`
- `packages/mcp-server/src/session.ts`
- `packages/mcp-server/test/baseline-disk-copy.test.ts`
- `packages/mcp-server/test/helpers/session-harness.ts`
- `packages/mcp-server/test/session-lifecycle.test.ts`

## Earlier operator contributions

Codex wrote or amended the following release tooling, configuration, fixtures and operator documentation. Changes to workspace manifests and launchers include mechanical installation fixes. Source notices retain upstream attribution.

- `.gitattributes`
- `.github/workflows/pages.yml`
- `.gitignore`
- `.kiro/agents/builder.json`
- `.kiro/agents/site-builder.json`
- `docs/benchmark/editor-amendment.md`
- `docs/benchmark/editor-pilot-labels.tsv`
- `docs/benchmark/editor-pilot-snapshots.tsv`
- `docs/benchmark/ranked-snapshots-corrected.tsv`
- `docs/benchmark/ranked-snapshots-original.tsv`
- `docs/benchmark/receipt-notes.md`
- `docs/benchmark/reference-audit.md`
- `docs/benchmark/t1-t4-editor-path-verified-steps.tsv`
- `docs/benchmark/t1-t4-editor-path-verified.tsv`
- `docs/benchmark/t5-original-ranked-cohort.tsv`
- `docs/kiro/bring-your-own-agent.md`
- `eslint.config.js`
- `exam/archive/editor-environment-v1/README.md`
- `package-lock.json`
- `package.json`
- `packages/mcp-server/package.json`
- `packages/mcp-server/scripts/ghost-exam-mcp.mjs`
- `packages/runner/package.json`
- `packages/runner/scripts/ghost-exam.mjs`
- `packages/site/package.json`
- `packages/site/src/scaffold.test.ts`
- `power/ghost-exam/dev.kiro/INSTRUCTIONS.md`
- `scripts/build-human-assets.ts`
- `scripts/build-site-data.ts`
- `scripts/build-site-notices.mjs`
- `scripts/export-stills.ts`
- `scripts/ghost-exam-practice`
- `scripts/prepare-snapshots.ts`
- `third_party/NOTICES.md`

## Evidence and installed materials

The trace JSONL files contain the original examinee actions and grader results. Receipts were emitted by the runner. The ranked index, snapshot manifests, archived copies, and exported ranked Verdict image are derived artifacts. Codex ran those tools and verified the outputs. The design reference images and copy deck were supplied by Claude. Third-party binaries, fonts, source archives and licenses retain their original authorship.

Local conduct, usage, QA, capture and publication utilities are kept outside the public repository. They were used to operate and verify the exam. The source history and ranked traces remain separate from those operator records.
