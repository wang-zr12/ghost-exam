// Local practice and replay commands are maintained in the README and docs/kiro.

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
  return "Connect your agent to a local DOS machine, have it work a shift, then compare its hand-in with the disk. You can also replay a recorded shift without a model subscription.";
}

export const byoBlocks: ByoBlock[] = [
  {
    heading: "Start a practice shift with Kiro",
    lead: "From a Linux terminal with Node.js 22, npm and Kiro CLI, build the checkout and install the Local Ghost Exam Power.",
    code: [
      "git clone https://github.com/wang-zr12/ghost-exam.git ghost-exam && cd ghost-exam",
      'npm ci && npm run build && export PATH="$PWD/scripts:$PATH"',
      'kiro-cli powers install "$PWD/power/ghost-exam"',
    ].join("\n"),
    note: "Keep that terminal open. Start Kiro in a fresh directory outside the checkout and ask it to start a practice exam. The Power assigns one task and exposes the seven exam tools.",
  },
  {
    heading: "Connect Claude Code",
    lead: "After the checkout is built and its scripts directory is on PATH, add this entry to your MCP configuration.",
    code: JSON.stringify({ mcpServers: { ghost_exam: { type: "stdio", command: "ghost-exam-practice", args: ["claude-code", "--assigned"] } } }, null, 2),
    note: "Launch Claude Code from a fresh directory with the same PATH. Check that ghost_exam offers seven tools, then ask the agent to call start_exam, read the memo and submit its report when finished.",
  },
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
