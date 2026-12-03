# Boot floppy assets — source and provenance

Scope: the files in `third_party/boot/`. This note records where the binary
inputs come from and how the curated disk is built. Licensing items marked
**REVIEW** are left for the release review, not resolved here.

## Files

### `freedos722.img` — input (binary, local only)

The FreeDOS "Ripcord" boot disk: a 720 KB FAT12 floppy image from the v86 demo
(copy.sh/v86). It carries the FreeDOS kernel (`KERNEL.SYS`, build 2040-era),
the FreeCOM shell (`COMMAND.COM`, 0.82pl3-era), `CONFIG.SYS`/`AUTOEXEC.BAT`, the
FreeDOS tools under `FDOS\` (`HIMEM.EXE`, `EDIT.EXE`, `XCOPY.EXE`,
`ATTRIB.COM`), `VIM.EXE`, plus games, demos and assorted test programs.

- Upstream project: FreeDOS (https://www.freedos.org). "FreeDOS" is a trademark
  of Jim Hall; see the disk's own `README` (not carried onto the curated disk).
- Distribution image: the Ripcord boot disk bundled with the v86 emulator demo.
- This is a modern, open-source DOS. It is **not** software from 1991. Describe
  the machine as "a 1991-era PC", never the software as being from 1991.

**Local only.** This binary input is kept locally for the build and is not
published from this repository. The build fails with a clear message if it is
absent.

### `ghostexam-a.img` — output (generated, reproducible)

The curated Ghost Exam 720 KB boot floppy, produced from `freedos722.img` by
`packages/fat12/scripts/build-boot-floppy.ts`
(`npm run build:boot -w @ghost-exam/fat12`).

The build is deterministic: the same input image always yields the same output
bytes. It uses the `@ghost-exam/fat12` rewrite API, which preserves the original
FreeDOS boot sector byte for byte.

**Kept:** the boot sector, `KERNEL.SYS`, `COMMAND.COM`, `CONFIG.SYS`,
`FDOS\HIMEM.EXE`, `FDOS\EDIT.EXE`, `FDOS\XCOPY.EXE`, `FDOS\ATTRIB.COM`,
`VIM.EXE`, and a new `AUTOEXEC.BAT`.

**Dropped:** `GAMES\`, `DEMOS\`, and the test/extra files (`README`,
`DEBUG.COM`, `NASM.EXE`, `CAL.COM`, `CLOCK.COM`, `CPULEVEL.COM`, `PI.COM`,
`PRIMES.EXE`, `HELLO.*`, `TEST.COM`, `SIERPI~1.COM`, `X86TEST.ASM`, `FOO`).

**Installed `AUTOEXEC.BAT`** (CRLF, no banner):

```
@ECHO OFF
PATH=A:\;A:\FDOS
DATE 10-31-1991
TIME 23:47:00
B:
CLS
```

#### Known build note

The fat12 rewrite API rebuilds the directory tree from file contents and does
not carry over DOS file attributes or the original root-directory ordering. On
the curated disk, `KERNEL.SYS` and `COMMAND.COM` therefore appear with the
archive attribute (the source marked them read-only/hidden/system) and are no
longer the first root entries. The FreeDOS boot sector locates `KERNEL  SYS`
by name across the root directory and does not depend on its position or those
attributes, so the disk is expected to boot. Actual DOS boot (date, and the
switch to `B:`) is verified downstream in WP2.

## Licensing — REVIEW

- The FreeDOS kernel and FreeCOM are distributed under the **GNU GPL**. The
  project steering allows GPL for DOS-side assets under `third_party/`, provided
  they are redistributed with their license texts and a pointer to the
  corresponding source.
- **REVIEW:** obtain and commit (or link) the matching GPL source archive for
  the exact kernel/shell build in `freedos722.img`, and add the GPL license
  text here, before any public release that redistributes `ghostexam-a.img`.
- **REVIEW:** confirm the license of `VIM.EXE` (Vim has its own charityware
  license) and of the individual `FDOS\` tools, and record each one.
- **REVIEW:** confirm redistribution terms for the Ripcord disk image itself as
  bundled by the v86 demo.
