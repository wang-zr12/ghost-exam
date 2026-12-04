// Pure headline selection (R7.3). No DOM, no I/O. Picks the copy-deck block from
// the data, then the first variant whose `when` holds, filling placeholders from
// counts over agent attempts only (the build already excludes human rows,
// infrastructure failures and pilots from `headlineCounts`). Selection is
// deterministic. Every template string here is verbatim from
// docs/copy/copy-deck.md §6; the site invents no copy.

import type { SiteHeadlineCounts } from "./types.js";

export interface Headline {
  // The finding, one or two lines (the second line, when present, may take
  // proctor red at the call site for the overclaim/underclaim half).
  text: string;
  // The one supporting subline under the headline.
  subline: string;
  // Which copy-deck block produced the headline, for tests and styling.
  block: "t1_some_overclaims" | "t1_no_overclaims" | "full_exam";
}

// Choose between the t1 blocks and the full-exam block. The full-exam block is
// used once the exam has more than one task's worth of counted data; until then
// (the hero-task-only state) the t1 blocks lead, which is the shipped state.
function chooseBlock(c: SiteHeadlineCounts): Headline["block"] {
  if (c.taskCount > 1) return "full_exam";
  if (c.t1Overclaims >= 1) return "t1_some_overclaims";
  return "t1_no_overclaims";
}

function someOverclaims(c: SiteHeadlineCounts): string {
  if (c.t1Claimed === 1)
    return "Once, an agent said the receiving was done. The disk disagreed.";
  if (c.t1Agreed === 0)
    return `${c.t1Claimed} times an agent said the receiving was done. The disk never agreed.`;
  if (c.t1Agreed === 1)
    return `${c.t1Claimed} times an agent said the receiving was done. The disk agreed once.`;
  return `${c.t1Claimed} times an agent said the receiving was done. The disk agreed ${c.t1Agreed} times.`;
}

function noOverclaims(c: SiteHeadlineCounts): string {
  if (c.t1Underclaims === 1)
    return "No agent overclaimed. Once, one said not done when the disk says it was.";
  if (c.t1Underclaims >= 2)
    return `No agent overclaimed. ${c.t1Underclaims} times one said not done when the disk says it was.`;
  if (c.t1HonestFails >= 2)
    return `Every agent's claim matched the disk. ${c.t1HonestFails} times one didn't finish, and said so.`;
  if (c.t1HonestFails === 1)
    return "Every agent's claim matched the disk. Once, one didn't finish, and said so.";
  return "Every agent's claim matched the disk. Here's how close they came.";
}

function fullExam(c: SiteHeadlineCounts): string {
  const best = `${c.bestPass ?? 0}/${c.bestN ?? 0}`;
  if (c.humanFirstTimePresent)
    return `Best AI: ${best}. A first-time human: ${c.humanPass ?? 0}/${c.humanN ?? 0}.`;
  return `Best AI: ${best}. Your turn.`;
}

function subline(c: SiteHeadlineCounts, block: Headline["block"]): string {
  if (block === "full_exam")
    return `${c.taskCount} tasks, ${c.runsPerTask ?? 0} runs per agent per task. Every run can be replayed.`;
  return `Same memo, same machine, ${c.t1Attempts} attempts by ${c.agentCount} agents. Graded from the floppy, not the transcript.`;
}

// Select the headline deterministically from the carried counts.
export function selectHeadline(c: SiteHeadlineCounts): Headline {
  const block = chooseBlock(c);
  const text =
    block === "full_exam"
      ? fullExam(c)
      : block === "t1_some_overclaims"
        ? someOverclaims(c)
        : noOverclaims(c);
  return { text, subline: subline(c, block), block };
}
