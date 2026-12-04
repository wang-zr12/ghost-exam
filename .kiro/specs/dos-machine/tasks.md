# DOS machine implementation and verification map

Codex reconstructed this map from the repository. The entries identify the implementation and its regression coverage. Use the acceptance criteria in [requirements.md](requirements.md) when changing a release.

| Work | Requirements | Implementation | Verification |
|---|---|---|---|
| Build, inspect and rewrite FAT12 images | R1–R4 | `packages/fat12/src/image.ts`, `fat.ts`, `geometry.ts` | `image.test.ts` and `image.property.test.ts` cover file contents and rebuilds. Compare the boot sector before and after a rewrite. |
| Validate names, conflicts and allocation | R5–R6 | `packages/fat12/src/name.ts` and `image.ts` | Exercise invalid DOS names, colliding paths and capacity limits in the FAT12 suite. |
| Load the machine and establish a repeatable prompt | R7–R9 | `packages/dos-machine/src/node/assets.ts`, `node/machine.ts`, `browser/index.ts` | Run `machine.slow.test.ts` and `browser-loader.test.ts`. Verify boot, snapshot and restore with the release disks. |
| Decode the screen and bound observation time | R10, R13, R17 | `packages/dos-machine/src/screen.ts` and the Node screen reader | Run `screen.test.ts`. On a real emulator boot, compare rows, attributes and cursor before and after entering an editor. |
| Deliver paced text, keys and chords | R11–R12 | `packages/dos-machine/src/pacing.ts`, `keymap.ts` and `node/machine.ts` | Run `pacing.property.test.ts` and `keymap.test.ts`. Exercise the MCP editor input rejection and a subsequent legal key in the same session. |
| Read the mounted work disk and release emulator resources | R14–R15 | `readExamDisk` and `destroy` in `node/machine.ts` | Check disk bytes after DOS writes and run the task reference/blank proofs. |
| Curate the boot disk and trace its provenance | R16 | `packages/fat12/scripts/curate-boot-floppy.ts` and `build-boot-floppy.ts` | Run `curate-boot-floppy.test.ts`; boot from the tracked release asset in a fresh checkout. |
