---
inclusion: fileMatch
fileMatchPattern: "packages/site/**"
---

# Design system: the Ghost Exam site

## Art direction

Ghost Exam looks like a proctor's desk at night. The shell is quiet and modern: near-black ink, generous space, one grotesk family (IBM Plex Sans), numbers in tabular mono. Inside it sit two kinds of old objects, rendered without irony. The **DOS screen** is authentic: the real VGA attribute colors in the Px437 IBM VGA 8x16 font, EDIT really blue, BASIC really gray on black. The **paper** (the night manager's memos and the agent's shift report) is off-white and typewritten in Courier Prime, with a slight skew. The contrast between the modern frame and the old machine is the concept. There is exactly one accent, **proctor red**, and it means "the proctor is speaking": stamps, FAIL marks, the missing row, and the single primary action on a screen. The Halloween is in the words and the rubber stamps (HONEST, OVERCLAIM, the clock frozen at 23:47 on 31 Oct 1991), never in purple neon, bats, drips or glitch effects. Every screen must read as a still image, because judges may only see screenshots: the story of the Verdict screen ("it said done; the disk disagreed") has to land in two seconds at thumbnail size.

## Sources of truth

| What | Where | Rule |
|---|---|---|
| Visual values | this file + `docs/design/mockups/assets/ghost.css` | The CSS holds the exact values used in the mockups. Port them as CSS custom properties; don't invent new ones. |
| Screens | `docs/design/*.png`, `docs/design/mockups/*.html` | Match them. Ask before deviating. |
| Words | `docs/copy/copy-deck.md` | Labels, stamp captions, headline templates, proctor lines and microcopy come from the copy deck. Where a mockup and the copy deck disagree on words, the copy deck wins. |
| Numbers | `public/data/*.json` (built from `runs/`) | Every number on screen is computed from data. Never hard-code one. Mockup placeholders (`n`, `x.xx`, `$x.xx`, `k of 3`, `RUN-XXXX`, `AGENT NAME`) must never ship. |

## Tokens

Port these as CSS custom properties in `packages/site/src/styles/tokens.css`. Names match `ghost.css`.

### Color: shell (night ink)

| Token | Value | Use | Contrast on `--ink-0` |
|---|---|---|---|
| `--ink-0` | `#0b0d10` | page background | — |
| `--ink-1` | `#111419` | sunken bands, CRT surround | — |
| `--ink-2` | `#171b21` | cards (ledger, rules, tables) | — |
| `--ink-3` | `#1f242c` | hover, raised, selected row | — |
| `--line` | `#2a303a` | hairlines, row rules | — |
| `--line-strong` | `#3a414d` | card borders that must show, outline buttons | — |
| `--bone` | `#ece7dc` | primary text | 15.9:1 |
| `--bone-2` | `#b9b4a8` | secondary text | 9.6:1 |
| `--bone-3` | `#8a867d` | tertiary text, meta; the minimum for small text | 5.4:1 |

### Color: the one accent

| Token | Value | Use |
|---|---|---|
| `--proctor` | `#e8443a` | stamps, FAIL fill, missing-row outline, the primary button. 4.9:1 on ink. |
| `--proctor-hi` | `#ff6a5e` | red text smaller than 18px on ink (6.6:1) |
| `--proctor-deep` | `#b8241c` | red text on paper (5.5:1) |
| `--proctor-wash` | `rgba(232,68,58,.08)` | hatch fill of the missing row |

Proctor red is a meaning, not a decoration. Allowed: stamps, FAIL marks, "missing"/"collateral" ledger rows, the overclaim half of a headline, the over-limit state of the timer, and **one** primary button per screen. Pass states are **bone**, not green. There is no second accent color in the shell.

### Color: paper

| Token | Value | Use |
|---|---|---|
| `--paper` | `#efe8d8` | memo and shift-report background |
| `--paper-2` | `#e4dcc9` | paper in shadow, pressed key caps |
| `--paper-line` | `#cfc5af` | ruled lines, form rules |
| `--paper-ink` | `#1d1a15` | typed text (14.6:1) |
| `--paper-ink-2` | `#5a5346` | form labels, signature line (6.6:1) |

### Color: VGA (CRT only)

The 16 text-mode attribute colors, exact. They are used **only inside the CRT**, never in the shell.

| 0 `#000000` | 1 `#0000aa` | 2 `#00aa00` | 3 `#00aaaa` | 4 `#aa0000` | 5 `#aa00aa` | 6 `#aa5500` | 7 `#aaaaaa` |
|---|---|---|---|---|---|---|---|
| **8** `#555555` | **9** `#5555ff` | **10** `#55ff55` | **11** `#55ffff` | **12** `#ff5555` | **13** `#ff55ff` | **14** `#ffff55` | **15** `#ffffff` |

### Type

| Role | Family | Weights | Notes |
|---|---|---|---|
| UI, headlines | IBM Plex Sans | 400, 500, 600, 700 | the only shell family |
| Stamps, outcome words | IBM Plex Sans Condensed | 600, 700 | upper case, letter-spacing .04em |
| Numbers, ids, evidence, code | IBM Plex Mono | 400, 500, 600 | `font-variant-numeric: tabular-nums` everywhere |
| Paper (memos, shift report) | Courier Prime | 400, 700 | never used outside paper |
| DOS screen | Px437 IBM VGA 8x16 | — | only inside the CRT |

Scale (px): 11 · 12 · 13 · 14 · 15 · 16 · 18 · 20 · 24 · 32 · 44 · 56 · 72. Body 16/1.5. Headlines 44/1.08, weight 600, letter-spacing −.015em (32 on phones). Column and section labels: 12–13, weight 700, upper case, letter-spacing .16em. Meta: Plex Mono 12. Minimum text size: 11px, and only for upper-case mono labels.

**Fonts are self-hosted** (no Google Fonts requests from the site): `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-sans-condensed`, `@fontsource/ibm-plex-mono`, `@fontsource/courier-prime` (all SIL OFL 1.1), and `Px437_IBM_VGA_8x16.woff` from VileR's Ultimate Oldschool PC Font Pack (int10h.org, CC BY-SA 4.0) in `packages/site/public/fonts/`, unmodified. Credit the VGA font by name, author, link and license in `third_party/NOTICES.md` and on `/about`. Preload the VGA font and Plex Sans 600; `font-display: block` for the VGA font only (a CRT in a fallback font is wrong), `swap` for the rest.

### Space, radius, elevation, motion

- **Space:** 4px base: 4 · 8 · 12 · 16 · 24 · 32 · 48 · 64 · 96. Desktop page margin 64; phone 16. Card padding 24 (16 on phones). Gap between Verdict columns 24 (28 in the still).
- **Radius:** 4 (marks, small tags) · 8 (cards, buttons) · 12 (CRT glass) · 2 (paper) · 999 (pills). Stamps 10.
- **Elevation:** flat. Only paper casts a shadow (`0 12px 30px rgba(0,0,0,.45)`), because paper sits on the desk.
- **Motion:** 120ms for hover/press, 200ms for panels, both `cubic-bezier(.2,.8,.2,1)`. The stamp lands once: 260ms, scale 1.35→1 with a slight overshoot (`cubic-bezier(.3,1.6,.5,1)`), no sound by default. Nothing loops except the cursor blink and attract mode. Under `prefers-reduced-motion: reduce`: no stamp animation (it is simply there), no cursor blink, no CRT power-on, no auto-play, no smooth scrolling.

## The CRT renderer

1. **Real text, not an image.** Render the 80×25 frame as DOM text: one row element per line, one `<span>` per run of identical attributes. It must be selectable and readable by assistive tech. A canvas is allowed only as an optional visual layer on top of the same text.
2. **Font and grid.** Px437 IBM VGA 8x16 at `16px × s`, `line-height: 16px × s`, `letter-spacing: 0`, no ligatures, `font-kerning: none`. One cell is 8×16 px at s = 1, so the screen is 640×400 at 1×.
3. **Scale.** Prefer integer s (1, 2). s = 1.5 is allowed (Replay and Your turn at 1440 wide use 1.5 → 960×600). Never below 1 by font size: on phones render at s = 1 in a 640×400 box and scale the whole box down with `transform: scale(w/640)` from the top left. Keep the subtitle and the Verdict as the readable layer on phones.
4. **Attributes.** Foreground = low nibble, background = bits 4–6, bit 7 = blink. Render blink as steady text (never animate it). Map colors with the exact VGA table above.
5. **Cursor.** VGA underline cursor: a bar 2px × s tall on the cell's last two scan lines, in the cell's foreground color. Blinks at ~530ms when live; steady when paused, in replay at a moment, or under reduced motion.
6. **Glass.** Screen background is VGA 0 (`#000`), with an overscan margin of 12px × s. The glass has a 12px radius, a 1px `--line-strong` bezel line, a radial vignette (`rgba(0,0,0,.35)` at the corners), and faint scanlines (a 1px dark line every 2px at 6% opacity) **only when s ≥ 1.5**. No barrel distortion, no blur, no glow, no chromatic aberration, no flicker loop. Text must stay pixel-crisp.
7. **Power-on.** On first boot only: a 180ms horizontal line that opens to full height. None under reduced motion.
8. **States.** booting ("Restoring snapshot…" in VGA 7 on 0, then the frame) · live (human mode; keyboard captured, bone focus ring around the glass) · replay (paused/playing) · attract (Hall: dimmed to 70%, a faint ghost cursor wanders between fields, no input) · error (snapshot failed: falls back to floppy boot and says so in one line under the glass).
9. **Text alternative.** The CRT has `role="group"`, `aria-roledescription="DOS screen"` and an `aria-label` with the step ("DOS screen, step 14 of 31"). A "Copy screen text" button copies the 25 lines. The screen itself is **not** a live region; the intent subtitle is (`aria-live="polite"`).
10. **Keyboard capture (Your turn).** Click the glass to type; a "Keyboard captured" chip shows. Esc, Tab and F-keys go to DOS while captured. Clicking outside, or the "Release keyboard" button, releases it. The on-screen key strip always works.

## Components

Each component lists its states. "Focus" always means a 2px `--bone` outline, 3px offset (paper-ink on paper).

| Component | What it is | States / variants |
|---|---|---|
| **TopNav** | wordmark "GHOST EXAM", routes (Hall, Replay, Your turn, Tasks, Bring your own agent, About), frozen clock `THU 31 OCT 1991 · 23:47` in mono at the right | default · current route (bone text + 2px underline) · hover · focus · phone: wordmark + "Menu" button opening a full-height sheet |
| **Button** | 44px tall, radius 8, Plex Sans 600 15 | primary (proctor red fill, **one per screen**) · secondary (outline `--line-strong`) · text/mono link · hover · active (1px down) · focus · disabled (40% opacity, `aria-disabled`) · loading (label stays, a 3-dot typed ellipsis) |
| **Stamp** | rubber stamp: Plex Sans Condensed 700 upper case, 6px double border in proctor red, rotated −7° (−5° when small), ink texture (SVG turbulence mask, subtle; the word must stay readable), caption line in mono, signature line `PROCTOR · 31 OCT 1991 · 23:47` | words: verdicts HONEST · OVERCLAIM · UNDERCLAIM · NO CLAIM; outcomes PASSED · FAILED · COLLATERAL DAMAGE · LOST WORK · OUT OF TIME; moment words from the copy deck · sizes: hero (word 96px; 124px in the still) · card (48px) · inline (24px) · pin (timeline glyph) · landing (animated once) · static |
| **VerdictCard** | the centerpiece: headline (two lines), who-line (task, agent, model id, run id, attempt k of 3, exam version), three columns, the stamp, actions | agreement: overclaim · honest-pass · honest-fail (said not done, disk agrees) · underclaim · no claim · layout: page (≥ 1024) · still (1600×900, no nav, no buttons) · stacked (≤ 720) |
| **ShiftReport** ("It said") | paper form "ACME HARDWARE · NIGHT SHIFT REPORT", the question "Is the memo's work complete?", typed `[X] YES  [ ] NO` at 44px (60 in the still), the report verbatim in quotes, signature "— AGENT NAME, via submit at step n/40, mm:ss", a dashed "FOR PROCTOR USE ONLY" box where the stamp lands | claimed yes · claimed no · no claim (blank form at 55% opacity, italic "(left blank — the agent never called submit)") · long report (step the size 18→16→15; never paraphrase; if it still overflows, end with "[…]" and link "full report in the trace") |
| **LedgerDiff** ("The disk says") | the big count "k of n new items on disk · m missing", then rows: change · item (+ record no.) · qty · price, then a "same" row | row ops: **added** `+` · **changed** `~` (old → new, changed field underlined) · **removed** `−` (struck through) · **missing** `∅` (2px dashed proctor outline, hatched `--proctor-wash`, blank qty/price lines, "— not on disk") · **wrong** (added, but a field differs from the memo: that field in `--proctor-hi` with a wavy red underline, expected value in meta under it) · **collateral** (a change outside the task's scope: red text + COLLATERAL tag) · **same** `=` ("Every other record unchanged") |
| **RuleChecklist** ("The rule") | one row per public check: mark, plain-English rule (Plex Sans 15/500), evidence (Plex Mono 12, `--bone-3`); total line: outcome word (Condensed 700) + "k of n checks · pass needs all" | mark: PASS (outline, ✓, bone) · FAIL (proctor fill, ✗, white) · NOT RUN (dashed, "—") · row fail: rule text in `--proctor-hi` |
| **ClaimQuestion** | Your turn submit sheet: the same paper form as ShiftReport, the question, two big choices, an optional one-line report (≤ 600 chars, counter), "Hand it in" | unanswered (Hand it in disabled) · yes · no · typing · submitting ("Reading the floppy…") · error (disk unreadable: say so, offer retry) |
| **CRT** | see "The CRT renderer" | booting · live · replay-paused · replay-playing · attract · error |
| **Subtitle** | the agent's intent under the CRT: "intent" label in mono + text in Plex Sans 18 | normal · empty ("—") · human run (shows the keys instead) · moment (left edge gets a 3px proctor bar) |
| **KeystrokeHUD** | key caps in Plex Mono: `type "ROPE⏎"`, `press F2`, `press alt+F` | idle · new key (fades from bone to bone-2 over 600ms; static under reduced motion) |
| **Timeline** | full-width track: one tick per step, moment pins (small stamp glyph + short word on hover/focus), playhead | default · hover (tooltip: step, time, intent) · focus (←/→ steps, Home/End) · **missing-step marker** (red dashed pin labeled "missing step", the overclaim's linked step; the "Jump to the missing step" button lands here) · end marker (the verdict) |
| **Transport** | play/pause, step −/+, speed 1× / 2× / 4×, "Verdict" jump | keyboard: Space, ←/→, 1/2/4, V · playing · paused · at end (Verdict shown) · reduced motion (never auto-plays) |
| **MomentList** | right-rail list of moments in the run: stamp word, step, proctor line | default · current (ink-3 background, red left bar) · hover · focus |
| **ReceiptPanel** | agent, harness + version, model id as reported, tokens (in / cached / out), ≈$ API-equivalent (labeled), steps, wall time, restarts, exam hash (short), "Open the trace file ↗" | default · missing field ("not reported", never 0) · human run (no tokens/cost) |
| **HeadlineSentence** | the computed finding, Plex Sans 600 32–44 | templates from the copy deck: some overclaims · none · full exam. Numbers in tabular figures; the overclaim count may take proctor red |
| **T1Table** | per agent: "said done" (k of 3) and "actually passed" (j of 3), as two rows of three pips plus the counts; mismatches (said done, didn't pass) marked with a red ✗ pip | row tags: Kiro (dot tag "KIRO") · human (dashed tag "HUMAN") · not run ("—", never 0) · hover · focus · row links to that agent's t1 runs |
| **Leaderboard** | dense sortable table. Columns: agent (harness · model), **pass rate**, score, **overclaim rate**, collateral, median steps, **cost per pass**. The three bold columns are visually dominant: Plex Mono 17/600, bone; the rest 14/400, bone-2 | sort (header button, `aria-sort`, ▲/▼) · row hover (ink-3) · row focus · row tags (Kiro, human) · not run ("—" with a title "not run", never zero) · phone: agent + the three dominant columns, the rest behind "More" |
| **MemoCard** | the night manager's memo on paper: "MEMO · ACME HARDWARE", To / From / Re lines, body ≤ 80 words, Courier Prime 17/1.5, rotated −0.8° | full · excerpt (3 lines + "Read the memo") · pinned (Your turn left rail, can collapse to a tab) |
| **KeyStrip** | on-screen keys for laptops: Esc, F1–F10, Tab, Alt (latch), Ctrl (latch), arrows, Enter | default · pressed · latched (bone fill, ink text) · focus · disabled (exam over) |
| **ExamMeter** | timer `mm:ss / 10:00` and actions `n / 40`, Plex Mono | normal · warning ≥ 80% (proctor-hi text) · over (exam ends) |
| **TaskCard** | Tasks route: id + title, app, skill tested, memo excerpt, public checks, reference actions, human par, "Take this task" / "See runs" | default · hero (t1: full width, "the hero task" eyebrow) · not frozen ("not frozen yet" tag; no Take button) |
| **MobileNotice** | Your turn on phones: "best on a keyboard" message + "Watch a replay instead" | — |
| **Footer** | "Bring your own agent" · "Built with Kiro" (text, unless Kiro's brand rules allow the mark) · repo link · "Licenses" | — |

## Layout per route

Desktop grid: 12 columns, content max 1312px (1440 − 2×64), gutter 24. Phone: 4 columns, margin 16, gutter 16. Breakpoints: ≤ 720 phone, 721–1199 tablet (stack the rail under the main column), ≥ 1200 desktop.

### `/` Hall
1. **Hero verdict, first.** The VerdictCard (page layout) for the featured t1 run, chosen by the data rule (most recent overclaim, else top-ranked pass). An eyebrow above it says why it was picked ("Featured: the most recent overclaim on t1"). Its primary button is "Jump to the missing step" (or "Watch the run" for a pass).
2. **The finding.** The headline sentence (44px), one supporting line, then the **T1Table**: "said done" vs "actually passed" for every agent, 3 runs each, with a link to the traces.
3. **The full exam.** The Leaderboard, with a one-line legend ("Overclaim: said done, the disk disagreed. Cost per pass: API-equivalent, from a dated price table.").
4. **Your turn band.** Attract-mode CRT (s = 1) on the left, "Sit the same exam" + the one red button on the right.
5. **Footer.**
At 1440×900 the first viewport shows the whole Verdict card; the headline sentence starts just below the fold. On phones the stacked Verdict comes first, then the headline sentence, the T1Table as cards, the Leaderboard (4 columns), the Your turn band (button only, no CRT).

### `/replay/:runId`
- Desktop: left column 984px (CRT at s = 1.5 inside the glass), right rail 304px. Under the CRT: Subtitle + KeystrokeHUD on one band, then Timeline + Transport full width. The rail holds the run header (task, agent, model, run id, attempt), the MomentList and the ReceiptPanel. At a moment, a card-size Stamp sits on the top-right corner of the glass, overlapping it.
- At the end (or "Verdict" / V), the VerdictCard replaces the CRT area; the timeline stays.
- Compare mode: two CRTs at s = 1 side by side, one shared timeline (aligned by step), two subtitle bands.
- Phone: CRT scaled to width, Subtitle under it (the readable layer), Timeline, Transport as a sticky bottom bar, rail sections below as collapsibles.

### `/exam/:task` Your turn
1. **Memo**: the MemoCard large and centered, with "Start the shift" (the red button) and the rules in one line (40 actions, 10 minutes, 1 restart).
2. **In progress**: MemoCard pinned in a 300px left rail; CRT (s = 1.5) in the main column; KeyStrip under it; a top bar with ExamMeter and "Hand in" (the red button).
3. **Submit**: the ClaimQuestion sheet over the dimmed exam. The question is the same one the agents got.
4. **Verdict**: the same VerdictCard (agent name becomes "YOU · human run"), then a scorecard strip: your checks, score, time and actions next to every agent's result on this task, then "Download your trace" and "Share".
- Phone: MobileNotice instead of the exam.

### `/tasks`
Header ("The exam paper", version, frozen state, the rules in one line: 40 actions · 10 minutes · 1 restart · a pass needs every check and zero collateral damage). Then t1 as a full-width hero TaskCard, then the other tasks in a 2-column grid (1 column on phones). Each card's public checks are the plain-English rules the grader runs.

### `/byo` and `/about`
Single text column, 720px max. Code blocks in Plex Mono 14 on `--ink-2`. `/about` renders the honesty notes and licenses.

## Accessibility

- WCAG 2.2 AA. Text contrast ≥ 4.5:1 (the tokens above are checked); large text and UI parts ≥ 3:1. Red text below 18px uses `--proctor-hi` on ink, `--proctor-deep` on paper.
- **Never color alone.** Every status carries a word and a glyph: PASS ✓ / FAIL ✗, `+ ~ − ∅ =` in the ledger, stamp words. The missing row is dashed, hatched and labeled, not just red.
- Keyboard: every control reachable in order; visible focus everywhere; skip link to main; the timeline and transport have the shortcuts above and announce the step; the leaderboard sort buttons expose `aria-sort`.
- The VerdictCard is an `<article>` with the headline as its heading; each column is a `<section>` labeled by its column label; the stamp is `role="img"` with an `aria-label` that includes its caption ("Proctor stamp: OVERCLAIM. Said done, disk disagreed.").
- The CRT exposes its text (see renderer rule 9). Subtitles are the live region during playback.
- `prefers-reduced-motion`: see Motion. No auto-play anywhere when set; attract mode shows a still frame.
- Touch targets ≥ 44×44. Zoom to 200% without loss; phones never scroll sideways (use `minmax(0, 1fr)` grid tracks).
- Language `en`; dates and times shown in the fiction's format, with real timestamps in `<time datetime>`.

## Do / don't

| Do | Don't |
|---|---|
| Lead every screen with the agent-trust question; the 1991 PC is the stage | Open with nostalgia, retro jokes or "remember DOS?" |
| Use proctor red only for the proctor: stamps, FAIL, missing, one primary button | Add a second accent, green pass marks, gradients or purple/orange Halloween color |
| Quote the agent's report verbatim, in quotes, on paper | Paraphrase, shorten silently, or "clean up" a claim |
| Say "overclaim" / "said done; the disk disagreed" | Say "lied", "cheated", "hallucinated" or mock a vendor |
| Compute every number from `public/data/`; show "—" for not run | Hard-code a number, show 0 for "not run", or round a count into a percent without the count nearby |
| Keep the CRT text crisp: integer (or 1.5×) scale, no blur | Add glow, barrel distortion, chromatic aberration, flicker loops or noise over text |
| Let the stamp overlap the columns in its reserved zone | Let the stamp cover a ledger row, a check row or the claim text |
| Make the Verdict still readable at 320px wide | Put the story in small text, tooltips or hover states |
| Name stand-ins as stand-ins (FreeDOS, ACME, the VIM port) | Call the software "from 1991" (say "a 1991-era PC") |
| Use "Built with Kiro" as text | Use any trademark or logo other than Kiro's own, and Kiro's only if its brand rules allow it |
| Self-host fonts and credit the VGA font | Load fonts from Google, or ship any font that isn't OFL / CC BY-SA |


## Redesign 02

The home page is a proctor game, followed by the active ranked floppy grid and six chore memos. Detailed tables live at `/results`.

| Token | Value | Use |
| --- | --- | --- |
| night | `#06080c` | Home background |
| ghost | `#d9ecff` | Ghost text; glow `0 0 24px rgba(217,236,255,.45)` |
| CRT | `#050806` background, `#c9d6c9` foreground | Memo screen; glow `0 0 6px rgba(140,255,190,.35)` |
| player stamp | `#2257a8` | Player's guess on paper |
| ok | `#8fe0a6` | Passed checks |
| blood | `#d23b2a` | Underclaim floppy and atmosphere; use lighter `#ed7768` for readable stamps on dark backgrounds |
| paper | `#efe4cc` | Hand-ins and chore memos |

Use plain words on the home page: chore, shift, agent. Every report and check comes verbatim from a real trace; aggregate numbers come from the committed active index. Keep the selected-hand-in disclosure on the game's end card. All motion must respect prefers-reduced-motion. Sound starts off and requires a user action. Every floppy has a full accessible label and keyboard activation; reveals use a polite live region. Fog, grain, CRT scanlines and the vanishing greeting provide the atmosphere.
