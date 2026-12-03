# Requirements: dos-machine

## Introduction

This spec covers two isomorphic/platform packages that give Ghost Exam a controllable 1991-era PC:

- **`fat12`** — build, read and rewrite FAT12 floppy images (720 KB and 1.44 MB). Isomorphic: no Node built-ins, so it runs in Node and in the browser.
- **`dos-machine`** — a v86 wrapper with Node and browser loaders: boot, snapshot/restore, read the text screen, send paced keystrokes, settle, and read the exam floppy (B:) bytes back for grading.

It also covers two supporting scripts: a **curated boot floppy builder** that trims the original FreeDOS 720 KB image and installs our AUTOEXEC.BAT, and a **headless probe** that reports which colour and cursor read method works so the design doc can record it.

All measured facts, tables and probe points come from the installed steering doc `.kiro/steering/dos-machine.md`. That doc is the requirements input; items it marks **probe** must be re-verified before code relies on them.

### Scope and work packages

- **WP1 — `fat12`.** The `fat12` package and its property tests.
- **WP2 — `dos-machine`.** The v86 wrapper, loaders, keyboard, screen, snapshot and disk read.
- **WP2b — scripts.** The curated boot floppy builder and the headless probe.

**Parallelism.** WP2 reads and parses B: bytes with `fat12`. To let WP2 start in parallel with WP1, `fat12`'s public interface is a shared contract of this spec (Requirement 1). WP2 codes against that interface; WP1 implements it. The two packages integrate at Requirement 14.

### Conventions (from steering)

- Small modules, named exports only, no default exports.
- `fat12` and the isomorphic parts of `dos-machine` import no Node built-ins; platform code lives in `src/node/` and `src/browser/`.
- Pure functions stay pure. `fat12` build/read/rewrite and the keyboard chunking/scancode functions do no I/O.
- DOS file names are 8.3 and upper case on the disk. DOS-side text (`.BAT`, `CONFIG.SYS`, `AUTOEXEC.BAT`, `.TXT` fixtures) is CRLF; everything else is LF.
- Errors carry an actionable message.

### Requirement index

| Req | Area | WP |
|---|---|---|
| 1 | `fat12` shared interface (parallelism contract) | WP1 / WP2 |
| 2 | `buildImage` | WP1 |
| 3 | `readImage` | WP1 |
| 4 | `rewriteImage` | WP1 |
| 5 | 8.3 name validation and upper-casing | WP1 |
| 6 | Capacity / free-space errors | WP1 |
| 7 | `createMachine` and loaders | WP2 |
| 8 | `boot` | WP2 |
| 9 | `snapshot` / `restore` | WP2 |
| 10 | `screen` (Frame) | WP2 |
| 11 | `type` (paced keyboard) | WP2 |
| 12 | `press` (keys and combos) | WP2 |
| 13 | `settle` | WP2 |
| 14 | `readExamDisk` | WP2 |
| 15 | `dispose` | WP2 |
| 16 | Curated boot floppy builder | WP2b |
| 17 | Headless colour/cursor probe | WP2b |

---

## Requirement 1 — `fat12` shared interface (parallelism contract)

**User story:** As a WP2 developer, I want `fat12`'s public interface fixed and documented up front, so that I can build `dos-machine` against it in parallel with WP1's implementation.

The interface exposes at least:

- `buildImage(options): Uint8Array`
- `readImage(bytes: Uint8Array): FatImage`
- `rewriteImage(bytes: Uint8Array, changes): Uint8Array`
- the types `Geometry = '720K' | '1440K'`, `FileEntry` (`path`, `bytes`, optional `date`), `FatImage` (a file tree with per-file `bytes`), and the error type(s) used for capacity and name failures.

### Acceptance criteria (EARS)

- **R1.1** The spec SHALL define the `fat12` public type signatures (`buildImage`, `readImage`, `rewriteImage` and their option/return types) before implementation begins.
- **R1.2** WHEN `fat12`'s public interface changes, the system SHALL keep the signatures in R1.1 as the single source WP2 depends on, so WP2 need not read WP1's implementation.
- **R1.3** The `fat12` package SHALL import no Node built-in modules, so it runs unchanged in Node and in the browser.
- **R1.4** `fat12` SHALL use only named exports (no default export).

---

## Requirement 2 — `buildImage`

**User story:** As the disk builder, I want to build a bootable-shaped FAT12 image from a set of files, so that I can produce the exam floppy and fixtures.

### Acceptance criteria (EARS)

- **R2.1** WHEN called with `{ geometry: '720K', label, files }`, `buildImage` SHALL return a `Uint8Array` of exactly 737,280 bytes with a valid FAT12 BPB for a 720 KB floppy.
- **R2.2** WHEN called with `{ geometry: '1440K', label, files }`, `buildImage` SHALL return a `Uint8Array` of exactly 1,474,560 bytes with a valid FAT12 BPB for a 1.44 MB floppy.
- **R2.3** WHEN `files` contains a path with directory components, `buildImage` SHALL create the intervening subdirectories and place the file in the correct directory.
- **R2.4** `buildImage` SHALL allocate each file's data contiguously and pack the FAT as 12-bit entries.
- **R2.5** WHEN a `FileEntry` has a `date`, `buildImage` SHALL write that date to the directory entry; otherwise it SHALL write a fixed default date.
- **R2.6** WHEN a `bootSector` is supplied, `buildImage` SHALL place those bytes in sector 0 while keeping a BPB consistent with the chosen geometry; otherwise it SHALL write a default boot sector.
- **R2.7** The volume `label` SHALL be written to the image (boot sector and/or root volume-label entry) in upper case, truncated to 11 characters.

---

## Requirement 3 — `readImage`

**User story:** As a grader, I want to read an image back into a file tree with bytes, so that I can inspect the disk the agent left behind.

### Acceptance criteria (EARS)

- **R3.1** WHEN given a valid FAT12 image, `readImage` SHALL return a file tree whose entries carry 8.3 names, directory nesting and exact file `bytes`.
- **R3.2** `readImage` SHALL return file byte lengths equal to the directory-entry file size, not the allocated cluster size.
- **R3.3** `readImage` SHALL traverse subdirectories to arbitrary depth.
- **R3.4** WHEN given bytes that are not a valid FAT12 image (wrong length or invalid BPB), `readImage` SHALL throw an error with an actionable message.
- **R3.5 (property)** FOR ANY valid file set in either geometry, `readImage(buildImage(files))` SHALL reproduce every file's name (upper-cased 8.3) and bytes exactly. *(PBT: round-trip)*

---

## Requirement 4 — `rewriteImage`

**User story:** As the curated-boot builder, I want to add, replace and remove files in an existing image without touching its boot sector, so that the disk still boots.

### Acceptance criteria (EARS)

- **R4.1** `rewriteImage(bytes, { replace, remove, add })` SHALL return a new `Uint8Array` with the requested files replaced, removed and added.
- **R4.2** `rewriteImage` SHALL preserve the original boot sector and BPB bytes exactly.
- **R4.3** `rewriteImage` SHALL not change the image geometry (byte length).
- **R4.4** WHEN `remove` names a directory, `rewriteImage` SHALL remove that directory and its contents and free their clusters.
- **R4.5** WHEN a requested change would exceed capacity, `rewriteImage` SHALL throw the capacity error from Requirement 6 and SHALL NOT return a partially written image.
- **R4.6 (property)** FOR ANY valid image and any valid set of changes, the boot sector bytes of `rewriteImage(bytes, changes)` SHALL equal the boot sector bytes of the input. *(PBT: boot sector preserved)*

---

## Requirement 5 — 8.3 name validation and upper-casing

**User story:** As the disk builder, I want names validated and upper-cased to 8.3, so that the disk matches what DOS sees.

### Acceptance criteria (EARS)

- **R5.1** The system SHALL accept a name as valid 8.3 only when each path component has a base of 1–8 characters and an optional extension of 1–3 characters, using the permitted character set, and SHALL reject anything else.
- **R5.2** WHEN a valid name contains lower-case letters, the system SHALL upper-case it before writing it to the directory entry.
- **R5.3** WHEN a name is invalid (too long, empty component, illegal character, or more than one dot in a component), `buildImage`/`rewriteImage` SHALL throw an error naming the offending path.
- **R5.4 (property)** FOR ANY generated invalid name, `buildImage` SHALL reject it rather than writing a truncated or altered name. *(PBT: invalid names always rejected)*

---

## Requirement 6 — Capacity and free-space errors

**User story:** As a caller, I want a clear error when files don't fit, so that I don't ship a corrupt image.

### Acceptance criteria (EARS)

- **R6.1** WHEN the total of file data, directory entries and FAT overhead exceeds the geometry's capacity, `buildImage` SHALL throw an error that states the required and available space.
- **R6.2** WHEN the root directory would exceed its fixed entry count, the system SHALL throw an error that names the limit.
- **R6.3** `readImage` SHALL compute free space (free clusters × cluster size) consistently with how `buildImage` allocated it.
- **R6.4 (property)** FOR ANY valid file set that fits, free space reported after `buildImage`/`readImage` SHALL equal capacity minus allocated clusters, and SHALL never be negative. *(PBT: free-space accounting)*

---

## Requirement 7 — `createMachine` and loaders

**User story:** As a harness or site author, I want one `createMachine` entry point with a pluggable loader, so that the same wrapper runs in Node and in the browser.

### Acceptance criteria (EARS)

- **R7.1** `createMachine({ bootImage, examImage, loader })` SHALL return a machine handle exposing `boot`, `snapshot`, `restore`, `screen`, `type`, `press`, `settle`, `readExamDisk` and `dispose`.
- **R7.2** The package SHALL provide a Node loader under `src/node/` and a browser loader under `src/browser/`.
- **R7.3** The Node loader SHALL pass `wasm_path` as `node_modules/v86/build/v86.wasm` and configure v86 with `memory_size` 32 MiB, `vga_memory_size` 2 MiB, `bios` (seabios.bin), `vga_bios` (vgabios.bin), `fda` (boot image), `fdb` (exam image) and `autostart: true`.
- **R7.4** Loaders SHALL pass each image as `{ buffer: ArrayBuffer }` sliced to exactly the file's bytes.
- **R7.5** The isomorphic machine code SHALL import no Node built-ins; only the Node loader may.
- **R7.6** WHEN no `examImage` is supplied, `createMachine` SHALL still boot (no B: drive), and `readExamDisk` SHALL throw an actionable error.

---

## Requirement 8 — `boot`

**User story:** As a harness, I want `boot()` to return once the machine is at a DOS prompt, so that I can start interacting.

### Acceptance criteria (EARS)

- **R8.1** WHEN `boot()` is called, the system SHALL wait for the v86 `emulator-ready` event and then for the screen to contain a DOS prompt matching `/[A-Z]:\\>/`, with a 60,000 ms timeout.
- **R8.2** WHEN the prompt does not appear within the timeout, `boot()` SHALL reject with an actionable error.
- **R8.3** `boot()` SHALL resolve only after the screen has settled (Requirement 13).

---

## Requirement 9 — `snapshot` / `restore`

**User story:** As the human-mode and replay author, I want to snapshot and restore machine state, so that every attempt starts from the identical frozen moment.

### Acceptance criteria (EARS)

- **R9.1** `snapshot()` SHALL return the serialized v86 state from `save_state()`.
- **R9.2** `restore(state)` SHALL load a previously captured state via `restore_state(state)`.
- **R9.3** AFTER `restore(state)`, the system SHALL wait at least 200 ms and then read the whole screen from the adapter before any `screen()` result is reported.
- **R9.4 (property/integration)** AFTER `boot → snapshot → restore`, the Frame returned by `screen()` SHALL be identical to the Frame captured at snapshot time. *(@slow integration)*

---

## Requirement 10 — `screen` (Frame)

**User story:** As a replay and grading author, I want the 80×25 text screen as structured data, so that I can render it and assert on it.

### Acceptance criteria (EARS)

- **R10.1** `screen()` SHALL return a Frame of 25 rows × 80 columns read from the emulator's screen adapter (`get_text_screen()` / `get_text_row`), not from an event-built grid.
- **R10.2** `screen()` SHALL read the screen only after it has settled (Requirement 13).
- **R10.3** The Frame SHALL include the cursor column and row, read from the BIOS data area (`read_memory(0x450, 2)`) when available.
- **R10.4** The Frame SHALL include per-cell colours WHEN a colour read method is available; otherwise it SHALL return text-only and mark colours as absent.
- **R10.5** The colour/cursor read methods SHALL follow the probe order in steering (VGA text memory at `0xB8000`, then the VGA device buffer, then text only), using the first that works headless (Requirement 17).
- **R10.6** A `charCode` of 0 from the adapter SHALL be rendered as a space in the Frame.

---

## Requirement 11 — `type` (paced keyboard)

**User story:** As a harness, I want `type(text)` to deliver text without dropping characters, so that typed input is reliable despite the 15-key BIOS buffer.

### Acceptance criteria (EARS)

- **R11.1** `type(text)` SHALL split the text into chunks of at most 8 characters and send them via `keyboard_send_text` with at least 120 ms between chunks.
- **R11.2** The chunking SHALL be a pure function, independently testable without the emulator.
- **R11.3 (property)** FOR ANY input string, the ordered concatenation of its chunks SHALL equal the input, and no chunk SHALL exceed 8 characters. *(PBT: keyboard chunking)*
- **R11.4 (integration)** WHEN 200 characters are typed into a DOS command that echoes them, all 200 characters SHALL arrive intact. *(@slow integration)*

---

## Requirement 12 — `press` (keys and combos)

**User story:** As a harness, I want to press named special keys and modifier combos, so that I can drive EDIT, VIM and the DOS prompt.

### Acceptance criteria (EARS)

- **R12.1** `press(key, times)` SHALL send `times` (default 1) make/break scancode pairs for the named key via `keyboard_send_scancodes`, using the make codes in the steering table (enter, esc, tab, backspace, arrows, home, end, pgup, pgdn, del, f1–f10).
- **R12.2** For each key press, the system SHALL send the make code followed by the break code, where break = make | 0x80.
- **R12.3** For extended keys (arrows, home, end, pgup, pgdn, del), the system SHALL prefix both the make and the break with `0xE0`.
- **R12.4** `press('alt+x')` and `press('ctrl+x')` combos SHALL send: modifier make, key make, key break, modifier break.
- **R12.5** The scancode-generation SHALL be a pure function, independently testable without the emulator.
- **R12.6 (property)** FOR ANY supported key, its scancode sequence SHALL have balanced make/break pairs, with the `0xE0` prefix present on both make and break for extended keys. *(PBT: balanced scancodes)*
- **R12.7 (property)** FOR ANY supported combo, the emitted sequence SHALL be exactly modifier-make, key-make, key-break, modifier-break. *(PBT: combo ordering)*

---

## Requirement 13 — `settle`

**User story:** As every reader of the screen, I want to wait until the screen stops changing, so that I read a stable frame.

### Acceptance criteria (EARS)

- **R13.1** `settle({ quietMs: 300, maxMs: 5000 })` SHALL resolve once no `screen-put-char` event has fired for `quietMs`, or when `maxMs` has elapsed, whichever comes first.
- **R13.2** `settle` SHALL default to `quietMs` 300 and `maxMs` 5000 when no options are given.
- **R13.3** WHEN `maxMs` elapses before the screen is quiet, `settle` SHALL resolve (not reject), so slow programs such as bwBASIC startup (~2 s) complete.

---

## Requirement 14 — `readExamDisk`

**User story:** As a grader, I want the exact B: bytes after the exam, so that grading is from the disk and never from the screen.

### Acceptance criteria (EARS)

- **R14.1** `readExamDisk()` SHALL obtain the B: image bytes via the emulator's `get_disk_fdb()`.
- **R14.2** Because `get_disk_fdb()`'s return type is a steering **probe**, `readExamDisk()` SHALL normalize whatever it returns (e.g. `Uint8Array`, `ArrayBuffer`, or a wrapper object) to a `Uint8Array`.
- **R14.3** `readExamDisk()` SHALL return bytes that `fat12.readImage` can parse (Requirement 1 integration point).
- **R14.4 (integration)** WHEN a file is written inside DOS (via `copy con` or `echo > file`), `readExamDisk()` parsed by `fat12.readImage` SHALL show that file with its bytes. *(@slow integration)*
- **R14.5** `readExamDisk()` SHALL read the disk only after the app under test has closed its files, so buffered writes are flushed.

---

## Requirement 15 — `dispose`

**User story:** As a harness running many attempts, I want to release the machine cleanly, so that resources don't leak.

### Acceptance criteria (EARS)

- **R15.1** `dispose()` SHALL stop the emulator and release its resources and event listeners.
- **R15.2** AFTER `dispose()`, any further call on the machine handle SHALL throw an actionable "machine disposed" error.
- **R15.3** `dispose()` SHALL be idempotent; a second call SHALL not throw.

---

## Requirement 16 — Curated boot floppy builder

**User story:** As Codex, I want a script that curates the FreeDOS 720 KB image into our boot floppy, so that the machine boots straight to `B:\>` at the exam's frozen date and time.

### Acceptance criteria (EARS)

- **R16.1** The script SHALL read the original FreeDOS 720 KB image from `third_party/` and write `third_party/boot/ghostexam-a.img` using `fat12.rewriteImage`.
- **R16.2** The curated image SHALL keep `KERNEL.SYS`, `COMMAND.COM`, `CONFIG.SYS`, `\FDOS\HIMEM.EXE`, `\FDOS\EDIT.EXE`, `\FDOS\XCOPY.EXE`, `\FDOS\ATTRIB.COM` and `VIM.EXE`.
- **R16.3** The curated image SHALL remove `GAMES\`, `DEMOS\` and the test/demo files.
- **R16.4** The script SHALL write our `AUTOEXEC.BAT` in CRLF with exactly these lines: `@ECHO OFF`, `PATH=A:\;A:\FDOS`, `DATE 10-31-1991`, `TIME 23:47:00`, `B:`, `CLS`.
- **R16.5** Because `rewriteImage` preserves the boot sector (R4.2), the curated image SHALL remain bootable.
- **R16.6 (integration)** WHEN the machine boots the curated image, the settled screen SHALL show a `B:\>` prompt, and `DATE` SHALL report `10-31-1991`. *(@slow integration)*
- **R16.7** IF the curated image does not boot within a 30-minute timebox, THEN the build SHALL keep the original image as the boot floppy and the design doc SHALL document why the curation failed.
- **R16.8** The script SHALL be a portable Node script (no `rm -rf`, no shell-specific steps) and SHALL run in WSL.

---

## Requirement 17 — Headless colour/cursor probe

**User story:** As the design-doc author, I want a probe that reports which colour and cursor read method works headless, so that the recorded choice is grounded in a measurement, not a guess.

### Acceptance criteria (EARS)

- **R17.1** The probe script SHALL boot the machine headless and attempt each colour method in the steering order (VGA text memory `read_memory(0xB8000, 4000)`, then the VGA device text buffer, then text only), reporting which one works.
- **R17.2** The probe SHALL attempt to read the cursor via the BIOS data area (`read_memory(0x450, 2)`) and report whether it returned a plausible column/row.
- **R17.3** The probe SHALL print a single clear summary of the working colour method and cursor method.
- **R17.4** The probe result (colours and cursor) SHALL be recorded in this spec's `design.md`. *(design deliverable; verified when design.md is authored)*
- **R17.5** The probe SHALL be a portable Node script that runs in WSL and writes no secrets to its output.

---

## Property-test index (mapped to requirements)

| Property | Package | Requirement | Test file (`*.property.test.ts`) |
|---|---|---|---|
| `readImage(buildImage(files))` round-trips names and bytes, both geometries | `fat12` | R3.5 | `packages/fat12/test/round-trip.property.test.ts` |
| Free-space accounting correct and never negative | `fat12` | R6.4 | `packages/fat12/test/free-space.property.test.ts` |
| Invalid names always rejected | `fat12` | R5.4 | `packages/fat12/test/names.property.test.ts` |
| `rewriteImage` preserves boot sector bytes exactly | `fat12` | R4.6 | `packages/fat12/test/rewrite.property.test.ts` |
| Chunks concatenate back to input; no chunk > 8 | `dos-machine` | R11.3 | `packages/dos-machine/test/chunk.property.test.ts` |
| Balanced make/break pairs; E0 on both for extended keys | `dos-machine` | R12.6 | `packages/dos-machine/test/scancodes.property.test.ts` |
| Combos ordered modifier-make, key-make, key-break, modifier-break | `dos-machine` | R12.7 | `packages/dos-machine/test/scancodes.property.test.ts` |

Property tests run 200 cases in CI and 1,000 locally via `PBT_RUNS` (per the testing rules).

## @slow integration index (mapped to requirements)

| Integration check | Requirement |
|---|---|
| boot → snapshot → restore → `screen()` identical | R9.4 |
| 200 typed characters arrive intact | R11.4 |
| `readExamDisk()` reflects a file written by `copy con` / `echo > file` inside DOS | R14.4 |
| Curated image boots and shows `B:\>` with `DATE` reporting 10-31-1991 (or fallback documented) | R16.6, R16.7 |

## Deliverable checklist (from the brief)

- [ ] PBT (fat12): round-trip, free-space, invalid-name rejection, boot-sector preservation — R3.5, R6.4, R5.4, R4.6.
- [ ] PBT (keyboard): chunk concatenation and ≤ 8, balanced scancodes with E0, combo ordering — R11.3, R12.6, R12.7.
- [ ] @slow integration: snapshot/restore identity, 200 chars intact, `readExamDisk()` reflects a DOS-written file — R9.4, R11.4, R14.4.
- [ ] Curated image boots to `B:\>` with `DATE` = 10-31-1991, or fallback documented — R16.6, R16.7.
- [ ] Probe result (colours, cursor) recorded in `design.md` — R17.4.
