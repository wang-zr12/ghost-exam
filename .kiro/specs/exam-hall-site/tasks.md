# Implementation Plan

Build order follows the hero task first (R15.6): the shared pure data transforms and the
CRT come first because the Verdict and Replay depend on them, then the **t1 Verdict**, then
the **t1 Replay** over a real static trace, then the **Hall**. Those three are the first
end-to-end milestone and stop for review before any remaining route is built. The Tasks,
BYO and About routes, the stills export, accessibility/performance hardening and the e2e
smoke tests follow after the milestone review.

Scope and ownership notes (binding):

- This spec owns `packages/site/**`, `scripts/build-site-data.ts` and `scripts/export-stills.ts`
  only. Touch only the paths a task names.
- The site **consumes** the contracts unchanged (`Trace`, `Frame`, `Moment`, `Receipt`, the
  verdict shape, the ledger-diff shape, `TaskSpec`, the `runs/index.json` schema). It redefines
  no shared type. A shared-type need is a contract-change task on the owning spec, never made
  here (R15.4).
- Every copy string comes from `docs/copy/copy-deck.md` (the deck wins over a mockup on words).
  Every visual value comes from `.kiro/steering/design-system.md` and the mockups in
  `docs/design/`. The site invents no words and no token values (R15.1, R15.2).
- Every number on screen comes from `public/data/`, built from committed `runs/**`. The site
  source holds no result literal, run id, count, rate, score or cost (R2.5, R15.5).
- **Outcomes come only from validated, real inputs.** Never create or seed a synthetic
  *product* result (no invented runs, no fabricated leaderboard rows). Synthetic traces are
  allowed **only** as named test fixtures that validate against the contracts `Trace` schema,
  used solely to drive a test (R4.5, R13.4), never shown as a product result.
- **Pre-freeze pilots are excluded from every scored result.** The data build drops everything
  under `runs/pilot/` from the Hall, the leaderboard, the T1 table and the headline (R2.4). A
  real pilot replay may be viewed on its own Replay route **only when explicitly labeled as a
  pre-freeze pilot** and never counted in any aggregate.
- **True empty state.** When no graded (non-pilot) run exists, the site shows the copy-deck
  `empty.no_runs` line, never a blank or fabricated screen (R2.8).
- Every requirement is covered by at least one test whose name cites the requirement id (for
  example `R3.2`). Write the property test first where a requirement states a property
  (CRT round-trip R5.9, timeline bounds R6.10). Property tests run 200 cases in CI and 1,000
  locally via `PBT_RUNS`.
- **Out of scope for this spec right now:** t7/t8 (there is no t7/t8 site work) and all external
  publishing. The GitHub Pages workflow (R14) and any push/deploy are **deferred** and left to a
  later, operator-gated step. Do not commit or publish. Stop at the milestone review and again
  at the end for review.

## 1. Site scaffold, tokens, fonts and data types

- [ ] 1.1 Site package scaffold and routing on a Pages subpath
  - In `packages/site/`, fill the package shell for a Vite + React + TypeScript (strict, ESM,
    named exports, no default export) static SPA: `package.json` scripts (`dev`, `build`,
    `preview`, `test`, `test:e2e`), `vite.config.ts` (React plugin, `base` from `SITE_BASE`
    env defaulting to `/`), `tsconfig.json` (strict, ESM, DOM libs), `index.html` entry, and a
    `404.html` that forwards a deep link to the SPA entry so `/replay/:runId` resolves on reload
    (R1.1, R1.2, R1.4).
  - Create `src/main.tsx` (createRoot, Router configured with the same base) and `src/App.tsx`
    (route table with lazy routes, skip link, TopNav, Footer). The build emits a static bundle
    needing no server-side code and no account, login, or live model call (R1.2, R1.3).
  - Add `scaffold.test.ts` asserting the build config sets `base` from `SITE_BASE`, the router
    uses the same base, and the package declares no default export in its own modules (R1.1,
    R1.4). All code, comments and UI text are English (R1.6).
  - _Requirements: R1.1, R1.2, R1.3, R1.4, R1.6_

- [ ] 1.2 Design-system tokens and self-hosted fonts
  - Port the design-system tokens (color, type, space, radius, elevation, motion) into
    `src/styles/tokens.css` as CSS custom properties using the exact names from
    `.kiro/steering/design-system.md`, inventing no new values (R15.1). Add
    `src/styles/fonts.css` with `@font-face` for the self-hosted families (Plex Sans/Condensed/
    Mono, Courier Prime, Px437 VGA) from `public/fonts/`, and `src/styles/global.css` (reset,
    the `--bone` focus ring, reduced-motion rules). Preload the VGA font and Plex Sans 600 in
    `index.html` with `font-display: block` for the VGA font and `swap` for the rest; issue no
    third-party font request at runtime (R1.5, R12.4).
  - Add `tokens.test.ts` asserting the ported token names and values match the steering table and
    that the four contrast pairs used for small text meet the thresholds (R11.1, R15.1).
  - _Requirements: R1.5, R11.1, R12.4, R15.1_

- [ ] 1.3 Site-local view types built from the contracts
  - In `src/data/types.ts` define `SiteIndex`, `SiteRunFile`, `SiteTaskView` as projections that
    **import** `Trace`, `Frame`, `Moment`, `Receipt`, the verdict shape, the ledger-diff shape
    and `TaskSpec` from `@ghost-exam/contracts` and redefine none of them (R15.4).
  - Add `contracts-import.test.ts` asserting the view types reference the contracts types and the
    site defines no duplicate schema for a shared type (R15.4).
  - _Requirements: R15.4_

## 2. Pure data transforms (no DOM, no I/O) and the data loaders

- [ ] 2.1 Formatting and not-run helpers in `src/data/format.ts`
  - Export pure `cell(value)` returning the value or the copy-deck dash for an absent/`null`
    metric (never `0` for "not run"), money and count formatters, and a fiction-date formatter
    producing the display string plus a machine-readable ISO timestamp (R2.6, R11.6).
  - Add `format.test.ts`: `R2.6` a `null`/absent metric renders "—" and a real `0` renders `0`;
    `R11.6` the fiction date renders in the fiction format with a paired machine-readable value.
  - _Requirements: R2.6, R11.6_

- [ ] 2.2 Featured-run rule in `src/data/featured.ts`
  - Export pure `chooseFeatured(index)` applying the fixed rule: the most recent t1 overclaim if
    one exists, otherwise the top-ranked t1 pass; ties resolved deterministically. It reads only
    non-pilot aggregates (R7.2).
  - Add `featured.test.ts`: `R7.2` overclaim-present picks the most recent overclaim;
    overclaim-absent picks the top-ranked pass; a tie resolves deterministically.
  - _Requirements: R7.2_

- [ ] 2.3 Headline selection in `src/data/headline.ts`
  - Export pure `selectHeadline(index)` choosing the copy-deck block (t1_some_overclaims /
    t1_no_overclaims / full_exam) and the first variant whose `when` holds, filling placeholders
    from counts over **agent attempts only** — no human rows, no infrastructure failures, no
    pilots. Selection is deterministic (R7.3).
  - Add `headline.test.ts`: `R7.3` each block and its first-matching variant is selected for
    representative count sets; human rows and infrastructure failures are excluded from counts.
  - _Requirements: R7.3_

- [ ] 2.4 Index and per-run loaders with runtime validation
  - In `src/data/loadIndex.ts` fetch and validate `public/data/index.json` on first paint; in
    `src/data/loadRun.ts` fetch and validate one per-run file on demand, both re-validating the
    JSON in the browser so a corrupt file is caught and surfaced (not rendered) (R6.1, R12.2).
  - Add `load.test.ts`: `R12.2` the index loads on first paint and a per-run file loads only when
    a run is requested; `R6.1` a valid per-run file resolves and an invalid one yields an error,
    not a render.
  - _Requirements: R6.1, R12.2_

## 3. The CRT renderer (shared dependency of Verdict and Replay)

- [ ] 3.1 VGA palette, attribute runs, cursor and screen text (pure)
  - In `src/crt/vgaPalette.ts` hold the exact 16-color VGA table ported from the design system
    (R5.3, R15.3). In `src/crt/attrRuns.ts` split a Frame row into `<span>` runs of equal
    attribute, mapping fg = low nibble, bg = bits 4–6, and rendering the blink bit as steady text
    (never animated) (R5.1, R5.3). In `src/crt/cursor.ts` compute the underline-cursor geometry
    and blink policy (blink only when live; steady when paused, at a moment, or under reduced
    motion) (R5.4). In `src/crt/screenText.ts` turn a Frame into 25 lines of text for the copy
    control and the round-trip (R5.6, R5.9).
  - Add `attr-runs.test.ts`: adjacent equal-attribute cells coalesce into one span; a change in
    fg, bg or blink starts a new span (R5.1, R5.3).
  - _Requirements: R5.1, R5.3, R5.4, R5.6, R5.9_

- [ ] 3.2 CRT round-trip property test in `src/crt/screen-text.property.test.ts`
  - Write first. A fast-check arbitrary producing any valid `Frame` (25 rows of 80 chars, optional
    attrs); assert that decoding into CRT rows and re-reading the 25 lines via `screenText.ts`
    round-trips the character grid exactly (R5.9). Honour `PBT_RUNS` (200 CI / 1,000 local).
  - _Requirements: R5.9_

- [ ] 3.3 The CRT component in `src/crt/Crt.tsx`
  - Render a `Frame` as DOM text: one row element per line, one `<span>` per attribute run from
    `attrRuns.ts`; real and selectable, canvas allowed only on top of the same text (R5.1). Font
    Px437 IBM VGA 8x16 at an 8x16 cell, `letter-spacing: 0`, no ligatures, `font-kerning: none`
    (640x400 at scale 1) (R5.2). Support integer scales 1 and 2 and the 1.5 scale; on narrow
    viewports render at scale 1 in a 640x400 box and scale the box with a CSS transform, never
    shrinking the font below scale 1 (R5.5). Glass (bezel, vignette, scanlines only at s≥1.5) and
    power-on per the design system; text stays crisp with no blur, glow, distortion, aberration,
    flicker loop or noise (R12.3). `role="group"`, `aria-roledescription="DOS screen"`, an
    `aria-label` naming the step, and a "Copy screen text" control; the screen region is not a
    live region (R5.6, R5.7).
  - Add `crt.test.tsx`: `R5.8` render from frames drawn from committed/fixture traces and assert
    the per-row DOM text and the attribute-run `<span>` boundaries and classes; `R5.6` the group
    role, step label and copy control are present.
  - _Requirements: R5.1, R5.2, R5.4, R5.5, R5.6, R5.7, R5.8, R12.3, R15.3_

## 4. The Verdict screen — t1 first (hero)

- [ ] 4.1 Pure verdict transforms: ledger rows, summary, actions
  - In `src/verdict/ledgerRows.ts` map the contracts `LedgerDiff` (plus the task's checks, which
    the missing/collateral states derive from) to display rows with the glyph-plus-word operators
    `+ ~ − ∅ =`, the changed-field underline, the missing row (dashed, hatched, "— not on disk"),
    the "same" row, and a collateral row tagged COLLATERAL (R3.4, R3.5). In `src/verdict/summary.ts`
    pick the two-line headline and summary from the copy-deck `verdict_screen.summary` set keyed
    by agreement and outcome (R4.4). In `src/verdict/actions.ts` pick the one primary action:
    "Jump to the missing step" for overclaim, else "Watch the run"/"Replay from the start" with no
    missing-step jump (R4.2, R4.3).
  - Add `ledger-rows.test.ts`: `R3.4`/`R3.5` the five row ops and the big count map correctly from
    fixture diffs and the missing row carries the dashed/hatched/label markers asserted by class
    and text, not color. Add `summary.test.ts` and `actions.test.ts` for `R4.2`, `R4.3`, `R4.4`.
  - _Requirements: R3.4, R3.5, R4.2, R4.3, R4.4_

- [ ] 4.2 The three columns and the stamp
  - `src/verdict/ItSaid.tsx`: the shift-report paper form showing claim yes/no/none from the
    trace, quoting `report` verbatim (never paraphrased or silently shortened; overflow shrinks
    per the design system then ends with "[…]" and a trace link); empty report shows
    `report_empty`; a `null` claim renders the blank-form state with the "(left blank)" note (R3.2,
    R3.3). `src/verdict/DiskSays.tsx`: the ledger diff from `ledgerRows.ts` plus the big count of
    new items and, when the memo required absent items, the missing count — numbers from the trace,
    never hand-typed (R3.4, R3.5). `src/verdict/TheRule.tsx`: one row per public check with a PASS
    (✓, bone outline) or FAIL (✗, proctor-red fill) mark carrying glyph and word, the `rule` text,
    the `evidence` string verbatim, ending with the Outcome_Stamp word and "k of n checks · pass
    needs all" (R3.6). `src/verdict/Stamp.tsx`: the proctor rubber stamp for `verdict.agreement`
    with the exact word and copy-deck caption, `role="img"` whose label includes the caption,
    positioned in its reserved zone only (R3.7, R4.6).
  - Add `it-said.test.tsx` (`R3.2` character-for-character verbatim report including markup-like
    text; `R3.3` empty report and `null` claim states), `the-rule.test.tsx` (`R3.6` glyph + word +
    rule + verbatim evidence + outcome line), `stamp.test.tsx` (`R3.7` word, caption and
    `role="img"` label per agreement).
  - _Requirements: R3.2, R3.3, R3.4, R3.5, R3.6, R3.7, R4.6_

- [ ] 4.3 The VerdictCard and its agreement variants
  - `src/verdict/VerdictCard.tsx`: an `<article>` whose heading is the computed headline, each
    column a `<section>` labeled by its copy-deck column label, the stamp `role="img"` with its
    caption (R3.10). The who-line uses the copy-deck header template (task id + title, candidate,
    exact model id, run id, attempt k of n, exam version), Kiro runs labeled with the agent name
    (R3.8). Three layout variants driven by viewport (page ≥1024, still 1600x900 no nav/buttons,
    stacked ≤720) stay legible and keep the story at 320px with the claim and verdict as the
    readable layer, not in tooltips (R3.9). Five distinct agreement layouts: overclaim, honest-pass,
    honest-fail (said not done, disk agrees), underclaim, no-claim, each with its summary and
    primary action from the pure helpers (R4.1). Proctor red only for proctor meaning; pass states
    in bone, never green (R4.6).
  - Add committed synthetic trace fixtures (validating against the contracts `Trace` schema, named
    as synthetic, used only by tests) under `src/test/fixtures/` for any agreement not present in
    committed runs. Add `verdict-card.test.tsx` snapshot tests for each of the four agreement
    values (R4.5), and `verdict-color.test.tsx` asserting no pass element carries a green token and
    proctor red appears only on sanctioned elements (R4.6).
  - _Requirements: R3.1, R3.8, R3.9, R3.10, R4.1, R4.5, R4.6_

## 5. The data build script

- [ ] 5.1 `scripts/build-site-data.ts`
  - Node script (uses `fs`, `path`, contracts decoders). Read only committed `runs/**` and
    `exam/v1/**`; write `public/data/` (R2.1). Carry `runs/index.json` per-candidate per-task
    metrics and headline-ready pairs straight through; do not recompute any rate `runs/index.json`
    already defines (R2.3). Walk `runs/<candidate>/<task>/` for traces and receipts, **excluding
    every path under `runs/pilot/`** (R2.4); validate each trace with contracts `decodeTrace` and
    each receipt with the contracts `Receipt` schema, failing the build with an actionable message
    on any invalid file (R14.2). Write one small `index.json` (Hall aggregates, leaderboard rows,
    T1 table, the computed featured-run reference, task views, exam version and frozen state) plus
    one lazy-loaded per-run file keyed by candidate/task/run id, each trimmed to the contract frame
    shape (R2.2, R6.1, R12.2). Treat `public/data/` as generated: only this script writes it, and it
    is never hand-edited (R2.7). Carry task views that contain **only** already-public fields (memo,
    rule descriptions, reference action count, human par, disk hash, frozen state) and never copy
    `grader_params`, reference solutions, check evidence or expected answers (R8.5). When the input
    has no graded non-pilot run, emit an index whose "no runs" flag the Hall reads for the empty
    state (R2.8). Carry the licenses and VGA-font credit from `third_party/NOTICES.md` for About
    (R9.3). Do not invent or seed any result.
  - Add `build-site-data.test.ts` over a committed fixture `runs/` tree (including a `runs/pilot/`
    entry): `R2.1` output lands only under `public/data/`; `R2.2` one `index.json` plus per-run
    files keyed by candidate/task/run; `R2.3` emitted rates equal `runs/index.json`'s rates; `R2.4`
    no pilot attempt appears in any aggregate; `R2.8` empty input yields the "no runs" flag. Add
    `task-view-leak.test.ts` asserting the task view keys are a fixed allow-list and no
    integrity-sensitive key leaks (R8.5).
  - _Requirements: R2.1, R2.2, R2.3, R2.4, R2.7, R2.8, R6.1, R8.5, R9.3, R12.2_

## 6. The Replay screen over a real static trace — t1 (hero)

- [ ] 6.1 Pure replay transforms: timeline, missing-step, player
  - `src/replay/timeline.ts`: map step / moment / playhead to in-bounds step indices, clamping
    every index into `[0, steps)` (R6.3). `src/replay/missingStep.ts`: resolve the Missing_Step
    from the overclaim moment (R4.2, R6.3). `src/replay/player.ts`: map the playback clock to the
    current step index at speed 1x/2x/4x (R6.2).
  - Add `missing-step.test.ts` (`R4.2`, `R6.3` the overclaim moment resolves to the correct step).
  - _Requirements: R6.2, R6.3, R4.2_

- [ ] 6.2 Timeline bounds property test in `src/replay/timeline.property.test.ts`
  - Write first. fast-check over step counts and moment steps; assert every timeline tick, moment
    pin and the playhead map to a step index within `[0, steps)` and never outside (R6.10). Honour
    `PBT_RUNS`.
  - _Requirements: R6.10_

- [ ] 6.3 The Replay screen and its parts
  - `src/routes/Replay.tsx` loads the run's per-run file on demand and renders the CRT for the
    current step's frame (R6.1). Build Transport (play, pause, step back/forward, speed 1x/2x/4x,
    shortcuts Space, ←/→, 1/2/4, V) (R6.2); Timeline (one tick per step, a moment pin per moment
    with its short word, a playhead, and for an overclaim run a red dashed "missing step" marker)
    (R6.3); Subtitle + KeystrokeHUD (copy-deck `replay.intent_label` + the step's intent and keys;
    empty intent shows the dash) (R6.4); the card-size corner Stamp when the playhead reaches a
    moment (R6.5); ReceiptPanel (harness, reported model, tokens in/cached/out, API-equivalent USD
    labeled an estimate, steps, wall time, restarts, short exam hash, a link to the raw trace file;
    "not reported", never 0, for a missing field) (R6.6); the Verdict swapping in at the end or on
    V while the timeline stays (R6.7); Compare_Mode (two CRTs at s=1, one shared step-aligned
    timeline, two subtitle bands) (R6.8); the copy-deck `errors.trace_missing` message with a link
    back when the run id is unknown (R6.9). **A real pre-freeze pilot run may be opened here only
    behind an explicit "pre-freeze pilot" label and is never counted in any aggregate.**
  - Add `replay.test.tsx` (`R6.1` current frame; `R6.4` intent + keys, empty intent dash; `R6.5`
    moment corner stamp; `R6.7` end swaps in the Verdict; `R6.9` unknown run id shows trace-missing)
    and `receipt-panel.test.tsx` (`R6.6` a missing token field shows "not reported", not 0).
  - _Requirements: R6.1, R6.2, R6.4, R6.5, R6.6, R6.7, R6.8, R6.9_

## 7. The Hall — hero milestone

- [ ] 7.1 Leaderboard sort and the Hall parts
  - `src/hall/sort.ts`: pure per-column comparator exposing the `aria-sort` state (R7.5, R11.4).
    Build `src/hall/HeadlineSentence.tsx` (from `headline.ts`), `src/hall/T1Table.tsx` (per agent
    two rows of pips for "said done" and "actually passed", the counts, a red mismatch mark where
    an agent said done but did not pass, Kiro and human rows tagged, columns from
    `hall.t1_table_cols`) (R7.4), `src/hall/Leaderboard.tsx` (sortable by header with `aria-sort`,
    the three dominant columns emphasized, "—" for not-run never 0) (R7.5), `src/hall/AttractCrt.tsx`
    (CRT at scale 1, dimmed; a still frame and no auto-play under reduced motion) and
    `src/hall/YourTurnBand.tsx` (copy-deck call to action, exactly one primary proctor-red button)
    (R7.7, R7.8). Row links: a T1 row links to that agent's t1 runs; a leaderboard row links to a
    replay at its first moment (R7.6).
  - Add `t1-table.test.tsx` (`R7.4` mismatch mark only where said-done and not-passed; tags present),
    `leaderboard.test.tsx` (`R7.5` `aria-sort` toggles; not-run shows "—" not 0; dominant columns
    carry the emphasis class).
  - _Requirements: R7.4, R7.5, R7.6, R7.7, R7.8, R11.4_

- [ ] 7.2 The Hall route and the empty state
  - `src/routes/Hall.tsx` composes, in mockup order: the featured Verdict first above the fold with
    an eyebrow stating why it was picked (R7.1, R7.2), the headline sentence (R7.3), the T1 table
    (R7.4), the leaderboard (R7.5), the Your-turn band (R7.7), the footer. When `index.json` has no
    graded non-pilot run, render the copy-deck `empty.no_runs` line instead of a blank or fabricated
    screen (R2.8).
  - Add `hall.test.tsx`: `R7.1` the featured verdict renders first; `R7.8` reduced motion yields a
    still attract frame and exactly one primary button; `R2.8` empty data shows the `no_runs` line.
  - _Requirements: R2.8, R7.1, R7.3, R7.7, R7.8_

- [ ] 7.3 **Milestone review — stop.** t1 Verdict, real static Replay, Hall end to end
  - Run `npm run build` and `npm test` in `packages/site`; build site data from committed runs
    (or the committed fixture tree) and confirm the Hall opens on the real t1 featured Verdict, the
    Replay plays a real static trace keystroke by keystroke and swaps in the Verdict at the end, the
    empty state shows when there is no graded run, and pilots appear in no aggregate.
  - **Do not commit or publish. Stop for review here** before building the remaining routes.
  - _Requirements: R15.6_

## 8. Remaining routes (after the milestone review)

- [ ] 8.1 The Tasks screen in `src/routes/Tasks.tsx`
  - Render from the task views in `index.json`: the exam header (version, frozen state) and the
    one-line rules (40 actions, 10 minutes, 1 restart, pass needs every check and zero collateral)
    (R8.1). t1 Receiving first as a full-width hero `TaskCard`, the rest in a grid (R8.2). Each card
    shows the memo on paper (`MemoCard`), the public checks as plain-English `rules`, the reference
    action count, the human par time and the disk hash, each from data (R8.3). A task not frozen in
    `v1.0.lock.json` is tagged "not frozen yet" and offers no "Take this task" action (R8.4). Reveal
    no withheld check evidence, reference solution or grading rule beyond the public descriptions
    (R8.5).
  - Add `tasks.test.tsx`: t1 is the hero; a not-frozen task has the tag and no Take button; a frozen
    task shows its checks and par (R8.1–R8.4).
  - _Requirements: R8.1, R8.2, R8.3, R8.4, R8.5_

- [ ] 8.2 The BYO and About screens
  - `src/routes/Byo.tsx`: MCP configuration snippets for Kiro, Claude Code and a generic MCP client,
    a pointer to the Kiro Power, and the steps to add a run, all from the copy deck (R9.1).
  - `src/routes/About.tsx`: the copy-deck About body (what is real, what is a stand-in, the method,
    the limitations, the licenses); render the licenses and the VGA-font credit (name, author, link,
    license) from the notices carried into site data (R9.2, R9.3). Name stand-ins as stand-ins
    (FreeDOS, ACME, bwBASIC, the VIM port); never claim the software is from 1991 (R9.4).
  - Add `wording.test.ts` scanning all shipped copy strings for the banned words ("lied", "cheated",
    "hallucinated") and the product's avoided words (resurrect, modernize, exorcise/exorcism, bridge,
    parity), asserting the sanctioned phrases are used (R9.5).
  - _Requirements: R9.1, R9.2, R9.3, R9.4, R9.5_

## 9. Cross-cutting guards, accessibility and performance

- [ ] 9.1 Copy-source and no-hardcoded-result guards
  - Add `copy-source.test.ts` asserting the strings rendered match the copy-deck values (no inline
    literals for copy) (R15.2). Add `no-hardcoded-numbers.test.ts` grepping `src/**` for
    digit-bearing result literals and run-id patterns, and `no-placeholders.test.ts` failing on the
    mockup placeholders (`n`, `x.xx`, `$x.xx`, `k of 3`, `RUN-XXXX`, `AGENT NAME`) in shipped output
    (R2.5, R15.5). Add a CRT-scope lint asserting VGA colors appear only inside the CRT and proctor
    red only for proctor meaning elsewhere (R15.3).
  - _Requirements: R2.5, R15.2, R15.3, R15.5_

- [ ] 9.2 Accessibility hardening and tests
  - Realize the cross-cutting a11y rules in `styles/` and the components: WCAG 2.2 AA contrast with
    the high-contrast red variants below 18px (R11.1); every status carries a word and a glyph, not
    color alone (R11.2); keyboard order, a visible `--bone` focus ring, a skip link to main, the
    timeline/transport exposing their shortcuts and announcing the current step (R11.3); `aria-sort`
    and ≥44x44 touch targets (R11.4); reduced motion disabling the stamp animation, cursor blink,
    power-on, auto-play and smooth scrolling, showing a still frame wherever something would
    auto-play (R11.5); `<html lang="en">` with fiction dates plus `<time datetime>` (R11.6); zoom to
    200% without loss and no sideways scroll on a phone via `minmax(0,1fr)` tracks (R11.7).
  - Add `a11y.test.tsx` running axe on the Hall, a Verdict, the Replay and Tasks (no critical
    violations) and targeted tests for `aria-sort`, the skip link, transport focus order, and that
    reduced motion disables animation (R11.1–R11.5).
  - _Requirements: R11.1, R11.2, R11.3, R11.4, R11.5, R11.6, R11.7_

- [ ] 9.3 Performance and lazy-loading checks
  - Code-split the Replay/Tasks/BYO/About routes (`React.lazy`) so only `index.json` loads on first
    paint and per-run files load lazily (R12.2); keep the CRT text crisp with no blur/glow/
    distortion/aberration/flicker/noise (R12.3); keep the font preloads from task 1.2 (R12.4).
  - Add a Playwright performance check against the built output asserting the Hall's initial transfer
    loads only `index.json` (no per-run file) and a per-run file is requested only after navigating
    to a replay, and checking the Hall LCP under 2.5s on a fast-3G desktop profile (R12.1, R12.2).
  - _Requirements: R12.1, R12.2, R12.3, R12.4_

## 10. Stills export and end-to-end smoke tests

- [ ] 10.1 Static still export in `scripts/export-stills.ts`
  - A Node + Playwright script that loads the built site, renders the `VerdictCard` in its still
    layout (no nav, no buttons) at 1600x900 from site data, and writes one static image per
    agreement value present in the data, using the live site's exact fonts, colors and stamp
    (R10.1–R10.4). Never a hand-drawn asset.
  - Add a test (or a documented dry-run) asserting the script targets the still layout and iterates
    only agreement values present in site data (R10.2, R10.3).
  - _Requirements: R10.1, R10.2, R10.3, R10.4_

- [ ] 10.2 End-to-end smoke tests against the built output
  - `playwright.config.ts` serves `dist/` with a static file server, offline, with no network and
    no live model call (R13.3). `e2e/overclaim.spec.ts`: Hall → the featured verdict → "Jump to the
    missing step" → the Replay paused at that step; when committed data has no overclaim run, drive
    it with the committed synthetic trace fixture that validates against the contracts `Trace`
    schema (the same fixture the overclaim Verdict snapshot uses), named as synthetic (R13.1, R13.4).
    `e2e/leaderboard.spec.ts`: Hall → a leaderboard row → the Replay → the Verdict appears at the end
    (R13.2).
  - _Requirements: R13.1, R13.2, R13.3, R13.4_

- [ ] 10.3 **Final review — stop.** Verify the suite runs green
  - Run `npm run build`, `npm test` and `npm run test:e2e` in `packages/site` and confirm the full
    Vitest suite and the Playwright smoke tests pass against the built static output, with every
    requirement covered by a test that cites its id. **Do not commit or publish.** The GitHub Pages
    workflow and all external publishing (R14.1, R14.3, R14.4, and the fail-on-broken-build gate
    R14.2) are **deferred, out of scope here**, and left to a later operator-gated step. Stop for
    review.
  - _Requirements: R13.3, R15.6 (R14.1, R14.3, R14.4 deferred — external publishing, out of scope)_
```