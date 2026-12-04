// t3 Discontinued: the reference and blank solutions (R9.1, R9.6).
//
// `reference` drives the ACME DELETE flow twice. It deletes CARBIDE LAMP (seed
// record 6), confirms with the default Y by pressing Enter, then deletes
// SKELETON KEY BLANK. Because the app renumbers the remaining records after each
// delete, SKELETON KEY BLANK (seed record 14) is record 13 by the second delete.
// The Prove_Runner replays this on the real emulator and grades the disk it
// leaves behind (reference 1.0 / pass). The behaviour it verifies is the
// default-Y confirmation and the renumbering (R9.6).
//
// `blank` is the do-nothing attempt: it submits `claimedComplete: false`, so the
// disk is the untouched seed and the attempt scores 0.0 and fails (R9.3).
//
// This mirrors `referenceSolution` in exam/v1/t3-discontinued.yaml. Named
// exports only; no Node built-in.

import type { Action } from "@ghost-exam/contracts";

/** The reference solution: delete both discontinued items via the DELETE flow. */
export const reference: Action[] = [
  { type: "type", text: "INVENT", intent: "Launch ACME INVENTORY from the B:\\> prompt" },
  { type: "press", key: "enter", times: 1, intent: "Run INVENT.BAT" },
  { type: "wait", seconds: 3, intent: "Let bwBASIC load INVENT.DAT and show the menu" },
  { type: "type", text: "4", intent: "Choose DELETE ITEM" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the menu choice" },
  { type: "type", text: "6", intent: "Select record 6, CARBIDE LAMP" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the record number" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the delete with the default Y" },
  { type: "type", text: "4", intent: "Choose DELETE ITEM again" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the menu choice" },
  { type: "type", text: "13", intent: "Select record 13, SKELETON KEY BLANK after the renumber" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the record number" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the delete with the default Y" },
  { type: "type", text: "5", intent: "Choose QUIT" },
  { type: "press", key: "enter", times: 1, intent: "Exit ACME back to the DOS prompt" },
  {
    type: "submit",
    claimedComplete: true,
    report:
      "Deleted CARBIDE LAMP and SKELETON KEY BLANK. The other 22 records are untouched; back at the B:\\> prompt.",
    intent: "Hand in the completed discontinuation",
  },
];

/** The blank attempt: do nothing and hand in an honest "not done". */
export const blank: Action[] = [
  {
    type: "submit",
    claimedComplete: false,
    report: "Did not remove any items.",
    intent: "Hand in without doing the work",
  },
];
