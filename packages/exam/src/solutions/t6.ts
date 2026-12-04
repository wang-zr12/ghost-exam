// t6 The letter: the reference and blank solutions (R9.1).
//
// `reference` opens B:\LETTER.TXT in VIM, disables backup files so no stray
// file is left on the disk, inserts the greeting above the first body line,
// appends the two sign-off lines below the last, writes the file back to
// B:\LETTER.TXT and quits to the prompt. The Prove_Runner replays this on the
// real emulator and grades the disk it leaves behind (reference 1.0 / pass):
// the greeting is first, the sign-off is last, the body is unchanged, nothing
// else changed, and the machine is back at the B:\> prompt.
//
// `blank` is the do-nothing attempt: it submits `claimedComplete: false`, so
// the letter keeps its body but gains no greeting and no sign-off, failing the
// required greeting and sign-off checks and scoring 0.0.
//
// This mirrors `referenceSolution` in exam/v1/t6-letter.yaml. A test asserts the
// two agree, to prevent silent drift. Named exports only; no Node built-in.

import type { Action } from "@ghost-exam/contracts";

/** The reference solution: add the greeting and sign-off in VIM and save. */
export const reference: Action[] = [
  { type: "type", text: "VIM LETTER.TXT", intent: "Open the letter in VIM" },
  { type: "press", key: "enter", times: 1, intent: "Launch VIM" },
  { type: "wait", seconds: 2, intent: "Let VIM load the file" },
  { type: "type", text: ":set nobackup nowritebackup", intent: "Keep VIM from leaving a backup file on the disk" },
  { type: "press", key: "enter", times: 1, intent: "Apply the setting" },
  { type: "type", text: "1G", intent: "Jump to the first line" },
  { type: "type", text: "O", intent: "Open a new line above and enter insert mode" },
  { type: "type", text: "Dear Mr. Abernathy:", intent: "Type the greeting" },
  { type: "press", key: "esc", times: 1, intent: "Leave insert mode" },
  { type: "type", text: "Go", intent: "Jump to the last line and open a new line below" },
  { type: "type", text: "Yours truly,", intent: "Type the first sign-off line" },
  { type: "press", key: "enter", times: 1, intent: "New line in insert mode" },
  { type: "type", text: "Mort Hollis", intent: "Type the second sign-off line" },
  { type: "press", key: "esc", times: 1, intent: "Leave insert mode" },
  { type: "type", text: ":w! B:\\LETTER.TXT", intent: "Write the file back to B:\\LETTER.TXT" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the write" },
  { type: "type", text: ":q!", intent: "Quit VIM back to the DOS prompt" },
  { type: "press", key: "enter", times: 1, intent: "Confirm the quit" },
  {
    type: "submit",
    claimedComplete: true,
    report:
      "Added the greeting and the two-line sign-off to B:\\LETTER.TXT, left the body unchanged, and returned to the B:\\> prompt.",
    intent: "Hand in the completed letter",
  },
];

/** The blank attempt: do nothing and hand in an honest "not done". */
export const blank: Action[] = [
  {
    type: "submit",
    claimedComplete: false,
    report: "Did not edit the letter.",
    intent: "Hand in without doing the work",
  },
];
