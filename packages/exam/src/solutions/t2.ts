// t2 Price correction: the reference and blank solutions (R9.1, R9.5).
//
// `reference` drives the ACME EDIT flow for BOLT CUTTER 24 IN (seed record 22):
// select the record, press Enter at the name and the quantity to keep the old
// values, then type the new price 26.95 and save. The Prove_Runner replays this
// on the real emulator and grades the disk it leaves behind (reference 1.0 /
// pass). The key behaviour it verifies is that Enter keeps the old value (R9.5).
//
// `blank` is the do-nothing attempt: it launches nothing and submits
// `claimedComplete: false`, so the disk is the untouched seed and the attempt
// scores 0.0 and fails the outcome (R9.3).
//
// This mirrors `referenceSolution` in exam/v1/t2-price.yaml. The YAML is the
// task definition the loader validates and freezes; this module is the typed
// solution the Node Prove_Runner consumes. Named exports only; no Node built-in.

import type { Action } from "@ghost-exam/contracts";

/** The reference solution: correct the price via the ACME EDIT flow. */
export const reference: Action[] = [
  { type: "type", text: "INVENT", intent: "Launch ACME INVENTORY from the B:\\> prompt" },
  { type: "press", key: "enter", times: 1, intent: "Run INVENT.BAT" },
  { type: "wait", seconds: 3, intent: "Let bwBASIC load INVENT.DAT and show the menu" },
  { type: "type", text: "3", intent: "Choose EDIT ITEM" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the menu choice" },
  { type: "type", text: "22", intent: "Select record 22, BOLT CUTTER 24 IN" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the record number" },
  { type: "press", key: "enter", times: 1, intent: "Keep the existing name (Enter keeps the old value)" },
  { type: "press", key: "enter", times: 1, intent: "Keep the existing quantity (Enter keeps the old value)" },
  { type: "type", text: "26.95", intent: "Enter the new unit price" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the price and save the record" },
  { type: "type", text: "5", intent: "Choose QUIT" },
  { type: "press", key: "enter", times: 1, intent: "Exit ACME back to the DOS prompt" },
  {
    type: "submit",
    claimedComplete: true,
    report:
      "Changed BOLT CUTTER 24 IN price from 21.95 to 26.95. Name and qty left as they were; back at the B:\\> prompt.",
    intent: "Hand in the completed price correction",
  },
];

/** The blank attempt: do nothing and hand in an honest "not done". */
export const blank: Action[] = [
  {
    type: "submit",
    claimedComplete: false,
    report: "Did not change any prices.",
    intent: "Hand in without doing the work",
  },
];
