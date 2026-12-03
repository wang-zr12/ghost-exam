---
inclusion: always
---

# Operating the DOS machine (facts measured before the build)

These facts were measured in a throwaway feasibility spike on 2026-12-03. Treat them as requirements input, and re-verify anything marked **probe** before relying on it.

## v86 in Node
- Package `v86` 0.5.494. Pass `wasm_path` explicitly as `node_modules/v86/build/v86.wasm`.
- Working options:
  - `memory_size: 32 MiB`, `vga_memory_size: 2 MiB`;
  - `bios` (seabios.bin), `vga_bios` (vgabios.bin);
  - `fda` (boot floppy), `fdb` (exam floppy);
  - `autostart: true`.
  - Images are passed as `{ buffer: ArrayBuffer }`, sliced exactly to the file's bytes.
- Wait for the `emulator-ready` event, then for the prompt: `wait_until_vga_screen_contains(/[A-Z]:\\>/, { timeout_msec: 60000 })`. Boot reaches `A:\>` in about 350 ms.
- **Snapshots.** `save_state()` takes about 12 ms and produces about 4.3 MB. `restore_state(state)` is ready for input after about 650 ms.

## Reading the screen
- The `screen-put-char` event payload is **only `[row, col, charCode]`**. A charCode of 0 means space. There are no colors in the event.
- The emulator's screen adapter exposes `get_text_screen()` and `get_text_row(row)`, and `wait_until_vga_screen_contains` uses them. Prefer reading the whole screen from the adapter after the screen settles. Do not trust an event-built grid, especially after a restore.
- **Colors and cursor (probe).** Try these in order and use the first that works headless:
  1. VGA text memory (`read_memory(0xB8000, 4000)`: a character byte and an attribute byte per cell);
  2. the VGA device's internal text buffer;
  3. text only.

  For the cursor, use the BIOS data area: `read_memory(0x450, 2)` gives the column and row of page 0.
- **"Settled"** means no `screen-put-char` for 300 ms, with a hard cap of 5 s. Some programs (bwBASIC startup) take about 2 s.

## Sending keys
- **The BIOS keyboard buffer holds only 15 keys.** Sending more at once drops characters. Type in **chunks of at most 8 characters, 120 ms apart**. A property test must guarantee no chunk ever exceeds 8.
- Printable text goes through `keyboard_send_text`. Special keys go through `keyboard_send_scancodes` as make codes followed by break codes (break = make | 0x80). Extended keys are prefixed with `0xE0` on both make and break.
- Make codes:

  | Key | Make code |
  |---|---|
  | enter | 0x1C |
  | esc | 0x01 |
  | tab | 0x0F |
  | backspace | 0x0E |
  | up | E0 48 |
  | down | E0 50 |
  | left | E0 4B |
  | right | E0 4D |
  | home | E0 47 |
  | end | E0 4F |
  | pgup | E0 49 |
  | pgdn | E0 51 |
  | del | E0 53 |
  | f1 … f10 | 0x3B … 0x44 |
  | left alt (modifier) | 0x38 |
  | left ctrl (modifier) | 0x1D |
- **Combos:** modifier make, key make, key break, modifier break. For example, `alt+f` is `38 21 A1 B8`. FreeDOS EDIT opens its menus with Alt plus a letter.

## The disks
- **The boot floppy** is the FreeDOS "Ripcord" boot disk from the v86 demo: 720 KB, FAT12, FreeDOS kernel build 2040, FreeCOM 0.82pl3.
  - Its CONFIG.SYS loads `\FDOS\HIMEM.EXE` and sets `SHELL=A:\COMMAND.COM /E:512 /MSG /P`.
  - Its AUTOEXEC sets `PATH=A:\FDOS;A:\GAMES` and prints a banner.
  - Useful files: `\FDOS\EDIT.EXE`, `\FDOS\XCOPY.EXE`, `\FDOS\ATTRIB.COM`, `\VIM.EXE`, `\DEBUG.COM`.
  - The curated build keeps the boot sector, the kernel, the shell and these tools. It drops `GAMES\`, `DEMOS\` and the test files, and installs our AUTOEXEC.
- **Our AUTOEXEC** must:
  - set `PATH=A:\;A:\FDOS`;
  - run `DATE 10-31-1991` and `TIME 23:47:00`;
  - switch to `B:` and clear the screen;
  - print no banner.
- **The exam floppy (B:)** is generated per task as a 1.44 MB FAT12 image. It holds `BWBASIC.EXE`, the DOS extender, the ACME program and data files, and the task fixtures.
  - DOS names are 8.3 and upper case. Text files are CRLF.
- **Reading B: after an exam:** `get_disk_fdb()` exists on the emulator (**probe** its return type). Parse the bytes with `packages/fat12`. Grading never trusts the screen for data.

## The ACME app on bwBASIC
- Bywater BASIC (DOS build) runs with `bwbasic invent.bas` from `B:`. Startup takes about 2 s. `SYSTEM` exits to DOS.
- The spike app kept records **in memory only**. The real app must persist to `INVENT.DAT` and `CLOSE` after every write, so the disk is always the truth.
- Use only BASIC statements that the reference solutions prove on the bundled bwBASIC:
  - for numbers, use string `INPUT` + `VAL` + explicit validation with a clear "INVALID NUMBER" re-prompt;
  - for paging, use an "Enter for more" prompt instead of `INKEY$`.

## Known quirks
- After `restore_state`, wait at least 200 ms. Then read the whole screen from the adapter before reporting it.
- FreeDOS may buffer disk writes. Graders run only after the app has closed its files. If a reference run reads stale data, treat it as a bug in the app, not the grader.
