// Emulator integration tests. Tagged @slow: they boot a real v86 machine, so
// they run only under `npm run test:slow` (vitest --mode slow). They exercise
// real boot, snapshot/restore, long paced input, B: writes and disk read.

import { describe, expect, it, afterAll } from "vitest";

import { DosMachine } from "../src/node/machine.ts";
import { loadAssets } from "../src/node/assets.ts";

const SLOW = (import.meta as { env?: { MODE?: string } }).env?.MODE === "slow";
const describeSlow = SLOW ? describe : describe.skip;

// One machine per file keeps boots cheap; tests restore from a clean snapshot.
let machine: DosMachine | null = null;

afterAll(async () => {
  await machine?.destroy();
});

describeSlow("DosMachine on real hardware assets (@slow)", () => {
  it(
    "R-BOOT.1: boots the original FreeDOS disk to a DOS prompt",
    async () => {
      // The curated A: switches to B: and clears the screen, so it needs a
      // writable B: attached to reach its prompt. A copy of the boot disk is a
      // valid writable FAT12 image (the R-DISK.1 test uses the same pattern);
      // these tests only type at the prompt, so its contents do not matter.
      const base = await loadAssets();
      const examFloppy = base.bootFloppy.slice();
      machine = await DosMachine.boot({ ...base, examFloppy });
      const frame = await machine.settle();
      expect(/[A-Z]:\\>/.test(frame.text)).toBe(true);
    },
    120_000,
  );

  it(
    "R-SNAP.1: save_state and restore_state round-trip to a usable prompt",
    async () => {
      const m = machine!;
      const state = await m.snapshot();
      expect(state.byteLength).toBeGreaterThan(0);

      // Dirty the screen, then restore and confirm we are ready for input.
      await m.typeText("VER", { enter: true });
      await m.settle();
      await m.restore(state);
      const frame = await m.settle();
      expect(/[A-Z]:\\>/.test(frame.text)).toBe(true);
    },
    120_000,
  );

  it(
    "R-KBD.SLOW.1: a 200-character input lands on screen without dropped chars",
    async () => {
      const m = machine!;
      const state = await m.snapshot();
      await m.restore(state);
      await m.settle();

      // REM keeps DOS from running it; the text is echoed to the screen.
      const payload = "X".repeat(200);
      await m.typeText(`REM ${payload}`);
      const frame = await m.settle();
      // Count the X's visible on screen; the whole 200 should have arrived.
      const count = (frame.text.match(/X/g) ?? []).length;
      expect(count).toBeGreaterThanOrEqual(200);
      // Clear the line so later tests start clean.
      await m.restore(state);
      await m.settle();
    },
    120_000,
  );

  it(
    "R-DISK.1: writing a file to B: changes the disk bytes we read back",
    async () => {
      // Boot a dedicated machine with a writable B: (a copy of the boot disk).
      const base = await loadAssets();
      const examFloppy = base.bootFloppy.slice();
      const m2 = await DosMachine.boot({ ...base, examFloppy });
      try {
        const before = m2.readExamDisk();
        expect(before.byteLength).toBe(examFloppy.byteLength);

        // Switch to B: and write a small file via DOS redirection.
        await m2.typeText("B:", { enter: true });
        await m2.settle();
        await m2.typeText("ECHO HELLO GHOST> GHOST.TXT", { enter: true });
        await m2.settle({ quietMs: 500, capMs: 8000 });

        const after = m2.readExamDisk();
        expect(after.byteLength).toBe(before.byteLength);
        // The bytes must differ: a new directory entry and data cluster.
        expect(Buffer.from(after).equals(Buffer.from(before))).toBe(false);
        // The file name appears in the raw FAT12 directory area, upper-cased.
        const text = Buffer.from(after).toString("latin1");
        expect(text).toContain("GHOST");
      } finally {
        await m2.destroy();
      }
    },
    120_000,
  );

  it(
    "R-KEY.SLOW.1: special keys reach the guest (Backspace erases, Enter runs)",
    async () => {
      const m = machine!;
      const state = await m.snapshot();
      await m.restore(state);
      await m.settle();

      await m.typeText("VERX");
      await m.settle();
      // Backspace (special key 0x0E) erases the trailing X on the prompt line.
      await m.pressKey("backspace");
      const afterBs = await m.settle({ quietMs: 400, capMs: 4000 });
      // Read the line the cursor is actually on, not a hardcoded row: after the
      // curated A: clears the screen and switches to B:, the prompt no longer
      // sits on row 24. Fall back to the last row if no cursor is reported.
      const cursorRow = afterBs.cursor?.row ?? afterBs.rows.length - 1;
      const line = afterBs.rows[cursorRow] ?? "";
      expect(line).toMatch(/VER(?!X)/); // "VER" present, no trailing X
      expect(line).not.toMatch(/VERX/);

      // Enter (special key 0x1C) runs the command: VER prints a version line.
      await m.pressKey("enter");
      const ran = await m.waitForScreenContains([/FreeCom|FreeDOS|version/i], {
        timeoutMs: 6000,
      });
      expect(ran).not.toBeNull();

      await m.restore(state);
      await m.settle();
    },
    120_000,
  );

  it(
    "R-KEY.SLOW.2: a modifier combo is delivered as raw scancodes without error",
    async () => {
      // comboScancodes is proven byte-exact by the unit tests (alt+f = 38 21
      // A1 B8). Here we only confirm the live keyboard path accepts a combo and
      // the machine stays at a usable prompt afterward.
      const m = machine!;
      const state = await m.snapshot();
      await m.restore(state);
      await m.settle();

      await m.pressCombo(["alt"], "f");
      const frame = await m.settle({ quietMs: 400, capMs: 4000 });
      expect(/[A-Z]:\\>/.test(frame.text)).toBe(true);

      await m.restore(state);
      await m.settle();
    },
    120_000,
  );
});
