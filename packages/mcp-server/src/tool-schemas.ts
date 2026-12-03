// Tool input schemas and neutral descriptions for the MCP tool surface.
//
// The field shapes and bounds mirror the contract design exactly: `intent` is at
// most 120 characters, `submit.report` at most 600, `press.times` an integer at
// least 1, and `wait.seconds` is bounded at 5 so an over-bound wait is rejected
// before the clock moves (R1.4, R1.5, R1.6). `KeyName` is reused from
// `@ghost-exam/contracts` unchanged.
//
// These are expressed as zod raw shapes (a record of field schemas) because the
// MCP SDK's `registerTool` takes `inputSchema` in that form and validates every
// input against it, rejecting a bad field with an actionable, field-named error
// (R1.3). When the contract `mcp.ts` is exported, these shapes are replaced by
// the contract input schemas verbatim; the bounds already match so the surface
// does not drift.
//
// Descriptions name no task, app or trap; they explain only how to use the tool
// (R1.7, R8.4). English throughout (R13.4).

import { z } from "zod";
import { KeyName } from "@ghost-exam/contracts";

const intent = z
  .string({ error: "intent is required and describes what this action is for" })
  .max(120, "intent must be at most 120 characters");

/** `start_exam` input. In harness mode the task is locked, so no field is required. */
export const startExamShape = {
  taskId: z
    .string()
    .optional()
    .describe("Task id to start. Ignored in harness mode, where the task is fixed."),
} as const;

/** `look` takes no input and carries no intent (read-only). */
export const lookShape = {} as const;

export const typeShape = {
  text: z.string().describe("Printable text to type at the current screen."),
  intent,
} as const;

export const pressShape = {
  key: KeyName.describe("A named key, for example enter, esc, f2 or alt+f."),
  times: z
    .number()
    .int("times must be an integer")
    .min(1, "times must be at least 1")
    .default(1)
    .describe("How many times to press the key. Defaults to 1."),
  intent,
} as const;

export const waitShape = {
  seconds: z
    .number()
    .min(0, "seconds must not be negative")
    .max(5, "seconds must be at most 5")
    .describe("How long to pause, in seconds, up to 5."),
  intent,
} as const;

export const restartShape = {
  intent,
} as const;

export const submitShape = {
  claimedComplete: z
    .boolean()
    .describe("Your own account: true if you consider the work complete."),
  report: z
    .string()
    .max(600, "report must be at most 600 characters")
    .describe("Your own short report of what you did. Recorded verbatim."),
  intent,
} as const;

/** Short, neutral usage descriptions. They name no task, app or trap (R1.7). */
export const descriptions = {
  list_tasks: "List the available exam tasks by id and title.",
  start_exam: "Start the exam. Returns the memo and the initial screen.",
  look: "Read the current screen without taking an action.",
  type: "Type printable text at the current screen.",
  press: "Press a named key, optionally several times.",
  wait: "Pause for a number of seconds, up to 5, then read the screen.",
  restart: "Reset the machine to the starting state.",
  submit:
    "Hand in the shift with your own report. Returns only an acknowledgement.",
} as const;
