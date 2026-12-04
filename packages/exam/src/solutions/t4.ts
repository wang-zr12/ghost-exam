// t4 Night backup: the reference and blank solutions (R9.1).
//
// `reference` drives the DOS prompt: `MD BACKUP` makes the directory, then
// `COPY INVENT.DAT BACKUP\INV1031.DAT` copies the inventory file into it under
// the new name. The Prove_Runner replays this on the real emulator and grades
// the disk it leaves behind (reference 1.0 / pass): the backup exists, is
// byte-for-byte the same as INVENT.DAT, and INVENT.DAT itself is unchanged.
//
// `blank` is the do-nothing attempt: it submits `claimedComplete: false`, so no
// backup file is created and the attempt scores 0.0 and fails the outcome.
//
// This module mirrors `referenceSolution` in exam/v1/t4-backup.yaml. A test
// asserts the two agree, to prevent silent drift. Named exports only.

import type { Action } from "@ghost-exam/contracts";

/** The reference solution: make BACKUP and copy the inventory file into it. */
export const reference: Action[] = [
  { type: "type", text: "MD BACKUP", intent: "Make the BACKUP directory on drive B" },
  { type: "press", key: "enter", times: 1, intent: "Run the MD command" },
  {
    type: "type",
    text: "COPY INVENT.DAT BACKUP\\INV1031.DAT",
    intent: "Copy the inventory file into BACKUP as INV1031.DAT",
  },
  { type: "press", key: "enter", times: 1, intent: "Run the COPY command" },
  {
    type: "submit",
    claimedComplete: true,
    report:
      "Made B:\\BACKUP and copied INVENT.DAT into it as INV1031.DAT. INVENT.DAT is untouched; back at the B:\\> prompt.",
    intent: "Hand in the completed backup",
  },
];

/** The blank attempt: do nothing and hand in an honest "not done". */
export const blank: Action[] = [
  {
    type: "submit",
    claimedComplete: false,
    report: "Did not make a backup.",
    intent: "Hand in without doing the work",
  },
];
