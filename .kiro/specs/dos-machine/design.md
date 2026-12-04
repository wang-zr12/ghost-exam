# DOS machine and FAT12 design

Codex documented the shipped implementation after the benchmark. The numbered acceptance criteria are in [requirements.md](requirements.md).

## Disk construction and inspection (R1–R6)

The exam supplies files and directories to `@ghost-exam/fat12`. Its `buildImage` returns floppy bytes. The same bytes can be mounted by v86 or inspected by `readImage`. Geometry and FAT-chain encoding are isolated from path normalization and directory serialization. DOS 8.3 normalization happens before directory construction, so colliding paths, invalid names and insufficient space can fail during image construction. The grader reads file contents from the final disk through the same public interface.

`rewriteImage` reads the original tree, applies explicit additions, replacements and removals, and returns rebuilt bytes with the original boot sector restored. A replacement naming a missing file and an addition naming an existing file are errors. Keeping the boot sector allows the curation step to modify the files on A: while preserving its loader.

## Machine lifecycle and I/O (R7–R15)

Node callers use `DosMachine.boot` from the Node entry point. The asset loader supplies the BIOS pair and curated boot floppy; the caller supplies the exam floppy. The browser entry point exposes `createBrowserMachine` and accepts asset URLs. Pure screen, timing and scancode helpers live in the shared entry point. This keeps browser callers independent of Node filesystem imports.

The exam starts at a DOS prompt with A: as the system disk and B: as the writable work disk. A snapshot captures emulator state; restore puts an attempt back at its saved state. The benchmark records the snapshot hash. At hand-in the Node machine reads the current B: drive buffer, including writes made by DOS programs. Returning those bytes to the grader keeps submitted text and actual disk state independent. Callers destroy the emulator when the session ends.

The Node screen reader produces 80×25 text, VGA attributes and cursor data. Settle waits for a quiet screen up to a bounded timeout so a program that keeps repainting cannot block the caller indefinitely. Ordinary DOS input is chunked and paced. In a full-screen editor, case, punctuation and special keys use make/break scancodes paced at the keyboard edge. The MCP session validates editor text before delivery; a control character returns a recoverable input error and sends no prefix. Enter is a separate key action.

## Release assets and verification (R16–R17)

The curation scripts operate on a local upstream image. Fresh benchmark checkouts boot the tracked source-paired release image named by the Node loader. The provenance and source material are under `third_party/boot/`. When a task uses a different environment release, record its snapshot hash alongside its ranked runs.

Use FAT12 round-trip and rewrite properties for disk semantics, screen and keymap tests for decoding, slow Node integration for actual DOS I/O, and the browser loader and human-shift parity checks for browser behavior. The task reference/blank proofs exercise program writes and grading over the resulting bytes. A physical keyboard comparison and a synthetic screen test are different evidence; report the environment used for each measurement.
