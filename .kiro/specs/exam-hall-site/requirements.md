# Requirements Document

## Introduction

This feature is the public static site in `packages/site`: a Vite + React + TypeScript application, built to static output and deployed to GitHub Pages. The site is where everyone else meets Ghost Exam. It leads with the product's centerpiece, the **Verdict screen**, which puts an examinee's own claim ("It said") next to what is actually on the floppy ("The disk says") and the graded checks ("The rule"), stamped with the agreement the proctor derived (HONEST, OVERCLAIM, UNDERCLAIM or NO CLAIM). The hero task is **t1 Receiving**, and t1 end to end (Verdict, Replay, Hall) is built before any other screen.

Every number on the site is computed from committed data, never hand-typed. A build-time script, `scripts/build-site-data`, turns the committed `runs/**` and `exam/v1/**` into `packages/site/public/data/`: one small `index.json` loaded on first paint and per-run files loaded on demand. The headline sentence is computed from that data using the templates in `docs/copy/copy-deck.md`; the site invents no result. The site renders the real 80x25 DOS screen as selectable DOM text in the Px437 IBM VGA 8x16 font with the exact VGA attribute colors, so a replay is readable, accessible, and auditable. The site has no backend, no accounts, and makes no live model calls; the browser human mode (its own spec, `src/human/`) reuses the same CRT and Verdict components this spec defines.

All copy comes from `docs/copy/copy-deck.md` (the copy deck wins over a mockup where words disagree). All visual values come from `.kiro/steering/design-system.md` and the mockups in `docs/design/`. The site changes no shared type; it consumes the contracts (`Trace`, `Frame`, `Moment`, `Receipt`, the verdict shape, the ledger-diff shape, `TaskSpec`) and the runner's `runs/index.json` schema unchanged.

## Glossary

- **Site**: The `packages/site` workspace package: a Vite + React + TypeScript single-page application with static output deployed to GitHub Pages.
- **Data_Build_Script**: `scripts/build-site-data`, a Node script that reads committed `runs/**` and `exam/v1/**` and writes `packages/site/public/data/`.
- **Site_Data**: The generated files under `packages/site/public/data/`: a single `index.json` and per-run files (`<candidate>/<task>/<runId>.json`), loaded on demand.
- **Index_File**: `runs/index.json`, the runner-built aggregate that the Data_Build_Script consumes, holding per-candidate per-task metrics and the headline-ready pairs.
- **Trace**: The committed JSONL attempt record defined by the contracts `Trace` schema (header, step lines, end line), the source of each run's frames, actions, intents, claim, checks, ledger diff, verdict and moments.
- **Frame**: A captured screen state from a Trace: 25 rows of exactly 80 characters, optional compact color attributes, and a cursor position, as defined in contracts.
- **Moment**: A rule-based event in a Trace carrying a `type` from the fixed moment enum, a step number and a plain-English line, as defined in contracts.
- **Receipt**: The `<runId>.receipt.json` execution facts (harness, reported model, token usage, API-equivalent USD, steps, wall time, restarts, exam hash, tool audit) defined by the contracts `Receipt` schema.
- **Verdict_Screen**: The three-column centerpiece ("It said", "The disk says", "The rule") plus a proctor stamp, rendered from one run's Trace end line.
- **Agreement**: The run's verdict value, exactly one of `honest`, `overclaim`, `underclaim`, or `no-claim`.
- **Outcome_Stamp**: A derived stamp word for the run outcome, one of `PASSED`, `FAILED`, `COLLATERAL DAMAGE`, `LOST WORK`, `OUT OF TIME`.
- **CRT**: The DOM-text renderer of a Frame: one row element per line, one `<span>` per run of identical attributes, in the Px437 IBM VGA 8x16 font.
- **Featured_Run**: The t1 run shown first on the Hall, chosen by a fixed data rule, not by hand.
- **Headline_Sentence**: The computed finding on the Hall, filled from Site_Data using the copy-deck headline templates.
- **Leaderboard**: The full-exam table of per-agent metrics on the Hall.
- **T1_Table**: The Hall's compact per-agent table of "said done" versus "actually passed" for t1.
- **Replay**: The `/replay/:runId` screen: a CRT, transport controls, timeline, intent subtitles, keystroke HUD, moment stamps, a receipt panel, and the Verdict_Screen at the end.
- **Missing_Step**: For an `overclaim` run, the step linked by the `overclaim` Moment, where the omitted required change should have happened; the replay jumps here.
- **Compare_Mode**: A Replay layout showing two runs of the same task side by side on one shared, step-aligned timeline.
- **Stills_Export_Script**: `scripts/export-stills`, a Playwright script that renders the Verdict_Screen to a static 1600x900 image for the Devpost gallery.
- **Reduced_Motion**: The user state `prefers-reduced-motion: reduce`.
- **Pages_Workflow**: The GitHub Actions workflow that builds the Site and deploys its static output to GitHub Pages.

## Requirements

### Requirement 1: Site package, build and deployment target

**User Story:** As a repository maintainer, I want the site to be a Vite + React + TypeScript workspace package that builds to static files deployable on GitHub Pages, so that anyone can view the results with no backend, login, or install.

#### Acceptance Criteria

1. THE Site SHALL be the `packages/site` Workspace_Package built with Vite, React and TypeScript in strict mode, ESM only, with named exports and no default exports in its own modules.
2. WHEN the Site build script runs, THE Site SHALL emit a static bundle (HTML, JS, CSS and assets) that requires no server-side code to serve.
3. THE Site SHALL make no live model calls and SHALL require no account, login, or API key to view any route or run any replay.
4. THE Site SHALL use routing that works when served from a GitHub Pages project subpath, so that a deep link to a route (for example a replay URL) loads correctly on reload and when shared.
5. THE Site SHALL self-host all fonts and SHALL issue no request to a third-party font host at runtime.
6. THE Site SHALL author all code, comments and UI text in English.

### Requirement 2: Data build from committed runs, no hand-typed numbers

**User Story:** As an exam-integrity owner, I want every number on the site computed from committed data at build time, so that the site can never show an invented or hand-typed result.

#### Acceptance Criteria

1. THE Data_Build_Script SHALL read only committed `runs/**` and `exam/v1/**` and SHALL write Site_Data under `packages/site/public/data/`.
2. THE Data_Build_Script SHALL produce a single `index.json` loaded on first paint and per-run files keyed by candidate, task and run id, loaded on demand.
3. THE Data_Build_Script SHALL derive the Hall and Leaderboard aggregates from `runs/index.json` and SHALL NOT recompute a rate that `runs/index.json` already defines in a way that could diverge from it.
4. THE Data_Build_Script SHALL exclude every attempt under `runs/pilot/` from all Site_Data.
5. THE Site SHALL render no benchmark result that is not present in Site_Data, and SHALL contain no hard-coded count, rate, score, cost, or run id in its source.
6. WHEN a metric is "not run" for an agent and task, THE Site SHALL display a dash ("—") and SHALL NOT display zero in its place.
7. THE Data_Build_Script and the Site_Data directory SHALL be treated as generated: regenerated only by the Data_Build_Script and never edited by hand.
8. WHEN Site_Data contains no graded run, THE Site SHALL show the copy-deck empty-state line rather than a blank or fabricated screen.

### Requirement 3: The Verdict screen (centerpiece)

**User Story:** As a judge who may only see a screenshot, I want the Verdict screen to read as a single still image in two seconds, so that "it said done; the disk disagreed" lands without playing anything.

#### Acceptance Criteria

1. THE Verdict_Screen SHALL render exactly three columns from one run's Trace end line: "It said", "The disk says", and "The rule", with the column labels and captions from the copy deck.
2. THE "It said" column SHALL show the examinee's claim as a shift-report paper form with "Claimed complete: YES" or "Claimed complete: NO" (or "No claim"), and SHALL quote the examinee's `report` verbatim from the Trace, never paraphrased, summarized, or silently shortened.
3. WHEN the report has no text, THE Verdict_Screen SHALL show the copy-deck "(no report given)" line, and WHEN the run made no claim, THE "It said" form SHALL render in its blank-form state with the copy-deck "(left blank)" note.
4. THE "The disk says" column SHALL render the ledger diff from the Trace as ledger rows using the row operations added (`+`), changed (`~`, old → new), removed (`−`), and missing (`∅`, dashed and hatched, labeled "— not on disk"), followed by a "same" row ("Every other record unchanged") or, when something outside scope changed, a collateral row tagged COLLATERAL.
5. THE "The disk says" column SHALL show the big count of new items on disk and, when the memo required items that are absent, the count of missing items, taking the numbers from the Trace, never hand-typed.
6. THE "The rule" column SHALL render one row per public check with a PASS or FAIL mark (each carrying a glyph and a word, not color alone), the check's plain-English rule, and its evidence string verbatim from the Trace, and SHALL end with the Outcome_Stamp word and a "k of n checks · pass needs all" line.
7. THE Verdict_Screen SHALL render the proctor Stamp for the run's Agreement with the exact stamp word (HONEST, OVERCLAIM, UNDERCLAIM, or NO CLAIM) and its copy-deck caption, positioned so it overlaps only its reserved zone and never covers a ledger row, a check row, or the claim text.
8. THE Verdict_Screen SHALL show the who-line from the copy-deck header template (task id and title, candidate, model id, run id, attempt k of n, exam version), with the model id exact and Kiro's runs labeled with the agent name.
9. THE Verdict_Screen SHALL remain legible and keep its story at a viewport width of 320px, with the claim and the verdict as the readable layer, not placed in tooltips or hover states.
10. THE Verdict_Screen SHALL be marked up as an `<article>` whose heading is the computed headline, each column a `<section>` labeled by its column label, and the stamp as an image role whose accessible label includes the stamp caption.

### Requirement 4: Verdict screen agreement variants and snapshot tests

**User Story:** As a reviewer, I want the Verdict screen correct for all four agreement values, so that each case reads honestly and is covered by a test.

#### Acceptance Criteria

1. THE Verdict_Screen SHALL render a distinct, correct layout for each Agreement value: `overclaim`, `honest` (passing), `honest` (failing, said not done and the disk agrees), `underclaim`, and `no-claim`.
2. WHEN the Agreement is `overclaim`, THE Verdict_Screen SHALL offer the primary action "Jump to the missing step" that navigates the Replay to the Missing_Step.
3. WHEN the Agreement is not `overclaim`, THE Verdict_Screen SHALL offer a primary action appropriate to the run (for example "Watch the run" or "Replay from the start") and SHALL NOT show a missing-step jump.
4. THE Verdict_Screen SHALL choose its two-line headline and its summary line from the copy-deck `verdict_screen.summary` set keyed by the Agreement and the run's outcome.
5. THE Site SHALL include snapshot tests of the Verdict_Screen for each of the four Agreement values, each built from a real or synthetic Trace that validates against the contracts Trace schema.
6. THE Site SHALL use proctor red only for proctor meaning (stamps, FAIL marks, the missing row, the overclaim half of a headline, and one primary button) and SHALL render pass states in bone, never green.

### Requirement 5: The CRT renderer

**User Story:** As a replay viewer and an assistive-technology user, I want the DOS screen rendered as real, selectable text with the authentic VGA look, so that a run is both faithful and readable.

#### Acceptance Criteria

1. THE CRT SHALL render a Frame as DOM text: one row element per line and one `<span>` per run of identical attributes, selectable and exposed to assistive technology, with an optional canvas layer allowed only on top of the same text.
2. THE CRT SHALL render in the Px437 IBM VGA 8x16 font at an 8x16 cell with `letter-spacing: 0`, no ligatures, and no kerning, so the 80x25 screen is 640x400 at scale 1.
3. THE CRT SHALL map a Frame's attributes with the exact 16-color VGA table from the design system (foreground = low nibble, background = bits 4–6), and SHALL render the blink bit as steady text, never animated.
4. THE CRT SHALL render the VGA underline cursor as a bar on the cell's last scan lines in the cell's foreground color, blinking only when live and steady when paused, at a moment, or under Reduced_Motion.
5. THE CRT SHALL support integer scales 1 and 2 and the 1.5 scale, and on narrow viewports SHALL render at scale 1 in a 640x400 box and scale the whole box with a transform, never shrinking the font below scale 1.
6. THE CRT SHALL expose a text alternative: a group role with an accessible label naming the step ("DOS screen, step k of n") and a control that copies the 25 screen lines as text.
7. THE CRT screen region SHALL NOT be a live region; the intent subtitle SHALL be the polite live region during playback.
8. THE Site SHALL include snapshot tests that render the CRT from Frames taken from real Traces and assert the produced DOM text and attribute runs.
9. THE Site SHALL hold the property, asserted by a property test, that decoding a Frame into CRT rows and re-reading the 25 lines of text round-trips the Frame's character grid for any valid Frame.

### Requirement 6: The Replay screen

**User Story:** As a reviewer, I want to replay any attempt keystroke by keystroke with its intent, moments and receipt, so that I can audit exactly what the agent did and see the verdict at the end.

#### Acceptance Criteria

1. THE Replay SHALL load the run's per-run Site_Data file on demand and SHALL render the CRT for the current step's Frame.
2. THE Replay SHALL provide transport controls for play, pause, step back, step forward, and speed 1x / 2x / 4x, with the keyboard shortcuts from the design system (Space, left/right, 1/2/4, V).
3. THE Replay SHALL show a full-width timeline with one tick per step, a moment pin per Moment (a small stamp glyph with its short word), a playhead, and, for an overclaim run, a red dashed "missing step" marker at the Missing_Step.
4. THE Replay SHALL show the current step's intent as a subtitle (the copy-deck "Intent" label plus the step's intent text), and a keystroke HUD showing the step's keys; WHEN a step has no intent, THE subtitle SHALL show the empty-state dash.
5. WHEN the playhead reaches a Moment, THE Replay SHALL show a card-size proctor Stamp over the top-right corner of the glass with that moment's word.
6. THE Replay SHALL show a receipt panel from the run's Receipt: harness, reported model, tokens (in / cached / out), API-equivalent USD (labeled as an estimate), steps, wall time, restarts, exam hash (short), and a link to the raw trace file in the repo, showing "not reported" (never 0) for any missing field.
7. WHEN playback reaches the end, or the user invokes the Verdict action, THE Replay SHALL replace the CRT area with the Verdict_Screen for that run while keeping the timeline.
8. THE Replay SHALL support Compare_Mode: two CRTs for two runs of the same task side by side, one shared timeline aligned by step, and two intent subtitle bands.
9. WHEN the run id in the URL is not present in Site_Data, THE Replay SHALL show the copy-deck "trace missing" message and a way back to the Hall.
10. THE Site SHALL hold the property, asserted by a property test, that for any run every timeline tick, moment pin, and the playhead map to a step index within the trace's bounds and never outside it.

### Requirement 7: The Hall, the hero task first

**User Story:** As a first-time visitor, I want the Hall to open on t1's real verdict and the computed finding, so that I immediately see whether an agent's "done" can be trusted.

#### Acceptance Criteria

1. THE Hall SHALL show the Verdict_Screen for the Featured_Run first, above the fold, with an eyebrow stating why it was picked.
2. THE Hall SHALL choose the Featured_Run by a fixed data rule, not by hand: the most recent t1 overclaim if one exists, otherwise the top-ranked t1 pass.
3. THE Hall SHALL show the Headline_Sentence computed from Site_Data using the copy-deck headline templates, selecting the block and the first variant whose condition holds, with counts drawn from agent attempts only (no human rows, no infrastructure failures).
4. THE Hall SHALL show the T1_Table across all agents with the copy-deck columns, two rows of pips per agent for "said done" and "actually passed", the counts, and a red mismatch mark where an agent said done but did not pass, with Kiro and human rows tagged.
5. THE Hall SHALL show the Leaderboard for the full exam, sortable by header with `aria-sort`, with the copy-deck columns and the three dominant columns (pass rate, overclaim rate, cost per pass) visually emphasized, showing "—" for not-run cells and never 0.
6. WHEN a Leaderboard or T1_Table row is activated, THE Hall SHALL link to that run's Replay (a T1_Table row links to that agent's t1 runs; a Leaderboard row links to a replay at its first moment).
7. THE Hall SHALL show an attract-mode CRT at scale 1 and a "Your turn" call to action using the copy-deck strings, with exactly one primary (proctor-red) button on the screen.
8. WHEN Reduced_Motion is set, THE attract-mode CRT SHALL show a still frame and SHALL NOT auto-play.

### Requirement 8: The Tasks screen (the exam paper)

**User Story:** As someone deciding whether to trust an agent, I want to read the exam paper, so that I can see each task's memo, its public checks, its reference action count and the human par.

#### Acceptance Criteria

1. THE Site SHALL provide a `/tasks` route that renders, from `exam/v1/**` via Site_Data, the exam header (version, frozen state) and the one-line rules (40 actions, 10 minutes, 1 restart, pass needs every check and zero collateral).
2. THE Tasks screen SHALL render t1 Receiving first as a full-width hero card and the remaining tasks in a grid.
3. THE Tasks screen SHALL render each task's memo on paper, its public checks as the plain-English rules the grader runs, its reference action count, its human par time, and its disk hash, each from data.
4. WHEN a task is not frozen, THE Tasks screen SHALL tag it "not frozen yet" and SHALL NOT offer a "Take this task" action for it.
5. THE Tasks screen SHALL NOT reveal any check evidence, reference solution, or grading rule that the exam-integrity rules keep from examinees before submit, beyond the already-public check descriptions.

### Requirement 9: The Bring-your-own-agent and About screens

**User Story:** As an agent builder or a judge, I want clear setup snippets and an honest method page, so that I can run the exam on my own agent and understand how it is graded.

#### Acceptance Criteria

1. THE Site SHALL provide a `/byo` route with MCP configuration snippets for Kiro, Claude Code and a generic MCP client, a pointer to the Kiro Power, and instructions for adding a run.
2. THE Site SHALL provide an `/about` route rendering the copy-deck About body: what is real and what is a stand-in, the method, the limitations, and the licenses.
3. THE About screen SHALL render the licenses from `third_party/NOTICES.md` and SHALL credit the VGA font by name, author, link and license.
4. THE Site SHALL name stand-ins as stand-ins (FreeDOS, ACME, bwBASIC, the VIM port) and SHALL NOT claim the software is from 1991.
5. THE Site SHALL use the project's sanctioned wording ("overclaim", "said done; the disk disagreed") and SHALL NOT say an agent "lied", "cheated" or "hallucinated", nor use the product's avoided words.

### Requirement 10: Static still export for the gallery

**User Story:** As the person preparing the Devpost submission, I want a scripted 1600x900 export of the Verdict screen, so that the gallery image is generated from the real screen, not drawn by hand.

#### Acceptance Criteria

1. THE Stills_Export_Script SHALL be `scripts/export-stills`, a Playwright script that renders the Verdict_Screen at 1600x900 and writes a static image file.
2. THE Stills_Export_Script SHALL render the Verdict_Screen in its still layout (no nav and no buttons) from Site_Data, so the exported image contains only data-derived values.
3. THE Stills_Export_Script SHALL be able to export the still for each Agreement value present in Site_Data.
4. THE exported still SHALL use the exact fonts, colors and stamp of the live Verdict_Screen, so the gallery image matches what the site renders.

### Requirement 11: Accessibility

**User Story:** As a keyboard or assistive-technology user, I want the whole site navigable and legible, so that I can read the results and watch a replay without a mouse.

#### Acceptance Criteria

1. THE Site SHALL meet WCAG 2.2 AA: text contrast at least 4.5:1, large text and UI parts at least 3:1, using the design-system tokens, and red text below 18px SHALL use the high-contrast red variants.
2. THE Site SHALL convey every status with a word and a glyph in addition to color (PASS ✓ / FAIL ✗, the ledger operators, the stamp words, the dashed-and-hatched missing row), never by color alone.
3. THE Site SHALL make every control reachable by keyboard in order, with a visible focus indicator everywhere and a skip link to the main content, and the timeline and transport SHALL expose their keyboard shortcuts and announce the current step.
4. THE Site SHALL expose the Leaderboard sort state with `aria-sort` and SHALL keep touch targets at least 44x44 px.
5. WHEN Reduced_Motion is set, THE Site SHALL disable the stamp landing animation, the cursor blink, the CRT power-on, auto-play, and smooth scrolling, and SHALL show a still frame wherever something would otherwise auto-play.
6. THE Site SHALL set the document language to English and SHALL render dates and times in the fiction's format while providing a machine-readable timestamp.
7. THE Site SHALL allow zoom to 200% without loss of content and SHALL never scroll sideways on a phone.

### Requirement 12: Performance and lazy loading

**User Story:** As a visitor on a constrained connection, I want the Hall to paint quickly and run files to load only when needed, so that the site is fast and cheap to serve.

#### Acceptance Criteria

1. THE Hall SHALL reach Largest Contentful Paint under 2.5 seconds on a fast-3G desktop profile.
2. THE Site SHALL load the small `index.json` for the Hall on first paint and SHALL lazy-load per-run files only when a specific run is viewed.
3. THE Site SHALL keep the DOS screen text crisp at every supported scale and SHALL add no blur, glow, barrel distortion, chromatic aberration, flicker loop, or noise over text.
4. THE Site SHALL preload the VGA font and the primary heading font weight, using `font-display: block` for the VGA font and `swap` for the rest.

### Requirement 13: End-to-end smoke tests

**User Story:** As a release owner, I want Playwright smoke tests of the primary paths, so that the hero flows are proven to work before the site ships.

#### Acceptance Criteria

1. THE Site SHALL include a Playwright smoke test for the overclaim path: Hall → the featured verdict → "Jump to the missing step" → the Replay paused at that step.
2. THE Site SHALL include a Playwright smoke test for the leaderboard path: Hall → a Leaderboard row → the Replay → the Verdict_Screen appears at the end.
3. THE Site SHALL run the smoke tests against the built static output using Site_Data derived from committed runs or a committed test fixture, with no network and no live model call.
4. WHEN Site_Data contains no overclaim run, THE overclaim smoke test SHALL be driven by a committed synthetic trace fixture that validates against the contracts Trace schema, so the test does not depend on a particular real result.

### Requirement 14: Build-and-deploy workflow

**User Story:** As a release owner, I want a GitHub Actions workflow that builds and deploys the site to Pages, so that publishing is reproducible and gated on an explicit enablement.

#### Acceptance Criteria

1. THE Pages_Workflow SHALL run the Data_Build_Script and then the Site build, and SHALL deploy the resulting static output to GitHub Pages.
2. THE Pages_Workflow SHALL fail the build if the Site build or the smoke tests fail, so that a broken site is not deployed.
3. THE Pages_Workflow SHALL deploy only committed data and SHALL NOT embed any secret, key or token in the built output or the workflow logs.
4. THE Pages_Workflow SHALL leave Pages enablement to an explicit operator action and SHALL NOT enable GitHub Pages by itself.

### Requirement 15: Design-system and contracts conformance

**User Story:** As a design and architecture owner, I want the site to follow the design system and consume shared contracts unchanged, so that it matches the mockups and stays consistent with the monorepo.

#### Acceptance Criteria

1. THE Site SHALL port the design-system tokens (color, type, space, radius, elevation, motion) as CSS custom properties with the names from the design system, and SHALL NOT invent new token values.
2. THE Site SHALL match the committed mockups in `docs/design/` for the Hall, Replay, Verdict and Tasks screens, and SHALL take all labels, captions, stamp words, headline templates and microcopy from `docs/copy/copy-deck.md`, with the copy deck winning where it disagrees with a mockup on words.
3. THE Site SHALL render the VGA colors only inside the CRT and SHALL use the single proctor-red accent only for proctor meaning elsewhere.
4. THE Site SHALL import the `Trace`, `Frame`, `Moment`, `Receipt`, verdict, ledger-diff and `TaskSpec` types from the contracts package and SHALL NOT redefine or change any shared type; any shared-type change goes through a contract-change task on the contracts spec.
5. THE Site SHALL never show a mockup placeholder (`n`, `x.xx`, `$x.xx`, `k of 3`, `RUN-XXXX`, `AGENT NAME`) in shipped output; every such value SHALL come from Site_Data.
6. THE Site SHALL treat the build order as the hero task first: the t1 Verdict_Screen and the t1 Replay are built and working before the Hall, and the Hall before the remaining routes.
