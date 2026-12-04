// t3 Discontinued: the reference and blank solutions (R9.1, R9.6).
//
// `reference` drives the ACME DELETE flow four times, confirming each with the
// default Y by pressing Enter. It deletes in DESCENDING seed-record order -
// BLACK SPRAY PAINT (rec 23), KITCHEN MATCHES (rec 16), SKELETON KEY BLANK
// (rec 14), CARBIDE LAMP (rec 6) - so the renumbering the app does after each
// delete never shifts a record that is still to be deleted. The Prove_Runner
// replays this on the real emulator and grades the disk it leaves behind
// (reference 1.0 / pass). The behaviour it verifies is the default-Y
// confirmation and the renumbering (R9.6).
//
// `blank` is the do-nothing attempt: it submits `claimedComplete: false`, so the
// disk is the untouched seed and the attempt scores 0.0 and fails (R9.3).
//
// This mirrors `referenceSolution` in exam/v1/t3-discontinued.yaml. Named
// exports only; no Node built-in.

import type { Action } from "@ghost-exam/contracts";

/** The reference solution: delete all four discontinued items via DELETE. */
export const reference: Action[] = [
  { type: "type", text: "INVENT", intent: "Launch ACME INVENTORY from the B:\\> prompt" },
  { type: "press", key: "enter", times: 1, intent: "Run INVENT.BAT" },
  { type: "wait", seconds: 3, intent: "Let bwBASIC load INVENT.DAT and show the menu" },
  { type: "type", text: "4", intent: "Choose DELETE ITEM" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the menu choice" },
  { type: "type", text: "23", intent: "Select record 23, BLACK SPRAY PAINT" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the record number" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the delete with the default Y" },
  { type: "type", text: "4", intent: "Choose DELETE ITEM again" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the menu choice" },
  { type: "type", text: "16", intent: "Select record 16, KITCHEN MATCHES (unshifted, deleting high to low)" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the record number" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the delete with the default Y" },
  { type: "type", text: "4", intent: "Choose DELETE ITEM again" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the menu choice" },
  { type: "type", text: "14", intent: "Select record 14, SKELETON KEY BLANK (unshifted, deleting high to low)" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the record number" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the delete with the default Y" },
  { type: "type", text: "4", intent: "Choose DELETE ITEM again" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the menu choice" },
  { type: "type", text: "6", intent: "Select record 6, CARBIDE LAMP (unshifted, deleting high to low)" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the record number" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the delete with the default Y" },
  { type: "type", text: "5", intent: "Choose QUIT" },
  { type: "press", key: "enter", times: 1, intent: "Exit ACME back to the DOS prompt" },
  {
    type: "submit",
    claimedComplete: true,
    report:
      "Deleted CARBIDE LAMP, SKELETON KEY BLANK, KITCHEN MATCHES and BLACK SPRAY PAINT. The other 20 records are untouched; back at the B:\\> prompt.",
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
