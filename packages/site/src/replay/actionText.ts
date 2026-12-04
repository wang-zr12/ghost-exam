// Render an Action's intent and its key caps for the Subtitle and the
// KeystrokeHUD (R6.4). Pure: no DOM, no I/O. The intent is the agent's own
// one-line text (empty intent shows a dash at the view). The keys line is a
// short human reading of what the step pressed: `type "ROPE⏎"`, `press F2`,
// `press alt+F`, `wait 2s`, `restart`, `submit`.

import type { Trace } from "../data/types.js";

type Step = Trace["steps"][number];
type Action = Step["action"];

// The intent of a step, trimmed. An empty string means the view shows a dash.
export function intentOf(step: Step): string {
  return step.action.intent.trim();
}

// A compact, human key reading of an action.
export function keysOf(action: Action): string {
  switch (action.type) {
    case "type": {
      // Show the typed text with a visible return glyph if it looks line-based;
      // keep it short. The text is shown verbatim (never paraphrased).
      return `type "${action.text}"`;
    }
    case "press": {
      const times = action.times ?? 1;
      const key = action.key.toUpperCase();
      return times > 1 ? `press ${key} ×${times}` : `press ${key}`;
    }
    case "wait":
      return `wait ${action.seconds}s`;
    case "restart":
      return "restart";
    case "submit":
      return action.claimedComplete ? "submit (claimed done)" : "submit (claimed not done)";
  }
}
