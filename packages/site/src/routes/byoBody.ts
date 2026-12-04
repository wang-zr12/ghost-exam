// The /byo body. Every command here is quoted verbatim from the project README
// ("Replay a shift" and "Inspect the evidence"), the only tested instructions
// that exist in the repo today. The site does not invent MCP client
// configuration: the ghost-exam MCP server (`ghost-exam-mcp`) and the Kiro Power
// are not yet documented with a tested setup, so the page points to the repo for
// those rather than printing a config that has not been proven.

export interface ByoBlock {
  heading: string;
  // One lead paragraph for the block.
  lead: string;
  // Optional shell snippet (verbatim from the README), rendered in a mono code
  // block.
  code?: string;
  // Optional note under the snippet.
  note?: string;
}

export function byoLead(): string {
  return "Ghost Exam runs from a local checkout: replay a recorded shift, inspect the evidence on disk, and open the Exam Hall in a browser. No model subscription is needed to replay or inspect.";
}

export const byoBlocks: ByoBlock[] = [
  {
    heading: "Replay a shift",
    lead: "From a Linux checkout with Node.js 22 and npm installed, run these commands at the repository root.",
    code: [
      "npm ci",
      "npm run build",
      "npx --no-install ghost-exam verify-lock",
      "npx --no-install ghost-exam replay runs/codex-gpt-6-luna/t1/run-20261204-012052-7653cde2.jsonl --speed 4",
    ].join("\n"),
    note: "This recorded Receiving shift includes the DOS frames, keystrokes, original hand-in and final disk checks. Replay uses local files and requires no model subscription.",
  },
  {
    heading: "Open the Exam Hall",
    lead: "To open the Exam Hall and use the Replay Theater in a browser, start the local site and open the URL Vite prints.",
    code: "npm run dev --workspace @ghost-exam/site",
  },
  {
    heading: "Inspect the evidence",
    lead: "Each graded attempt has a JSONL trace and an adjacent receipt with the task, model, harness and tool audit. The task YAML defines the memo, reference and grading checks; the freeze file records the hashes of the task and starting disk.",
    code: "npm run exam:prove",
    note: "Run exam:prove to exercise the reference and blank submissions in DOS. Calibration pilots are preserved separately and are not in the results.",
  },
];
