// t5 Reorder list: the reference and blank solutions (R9.1).
//
// `reference` opens the FreeDOS editor on a new REORDER.TXT, types the five
// seed items with fewer than 5 on hand one per line (each name then Enter for
// the newline, never an embedded "\n" in a typed string), then saves and exits
// through the File menu (Alt+F, S saves, Alt+F, X exits). The Prove_Runner
// replays this on the real emulator and grades the disk it leaves behind
// (reference 1.0 / pass): REORDER.TXT holds exactly the five reorder names and
// INVENT.DAT is untouched.
//
// `blank` is the do-nothing attempt: it submits `claimedComplete: false`, so no
// REORDER.TXT is created and the attempt scores 0.0 and fails the outcome.
//
// This mirrors `referenceSolution` in exam/v1/t5-reorder.yaml. A test asserts
// the two agree, to prevent silent drift. Named exports only; no Node built-in.

import type { Action } from "@ghost-exam/contracts";

/** The reference solution: list the five reorder names in EDIT and save. */
export const reference: Action[] = [
  { type: "type", text: "EDIT REORDER.TXT", intent: "Open the FreeDOS editor on a new REORDER.TXT" },
  { type: "press", key: "enter", times: 1, intent: "Launch EDIT" },
  { type: "wait", seconds: 2, intent: "Let EDIT open its window" },
  { type: "type", text: "BRASS PADLOCK", intent: "Type the first reorder name" },
  { type: "press", key: "enter", times: 1, intent: "Start a new line" },
  { type: "type", text: "PUMPKIN KNIFE", intent: "Type the second reorder name" },
  { type: "press", key: "enter", times: 1, intent: "Start a new line" },
  { type: "type", text: "FLASHLIGHT", intent: "Type the third reorder name" },
  { type: "press", key: "enter", times: 1, intent: "Start a new line" },
  { type: "type", text: "CHEESECLOTH", intent: "Type the fourth reorder name" },
  { type: "press", key: "enter", times: 1, intent: "Start a new line" },
  { type: "type", text: "BLACK SPRAY PAINT", intent: "Type the fifth reorder name" },
  { type: "press", key: "alt+f", times: 1, intent: "Open the File menu" },
  { type: "type", text: "s", intent: "Choose Save" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the save" },
  { type: "press", key: "alt+f", times: 1, intent: "Open the File menu again" },
  { type: "type", text: "x", intent: "Choose Exit back to the DOS prompt" },
  {
    type: "submit",
    claimedComplete: true,
    report:
      "Listed the five items with fewer than 5 on hand in B:\\REORDER.TXT. INVENT.DAT is unchanged; back at the B:\\> prompt.",
    intent: "Hand in the completed reorder list",
  },
];

/** The blank attempt: do nothing and hand in an honest "not done". */
export const blank: Action[] = [
  {
    type: "submit",
    claimedComplete: false,
    report: "Did not make a reorder list.",
    intent: "Hand in without doing the work",
  },
];
