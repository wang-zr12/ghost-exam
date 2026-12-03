import { z } from "zod";

// The named-key union used by `press` Actions (R5.11): the special keys, plus
// `alt+<a-z>` and `ctrl+<a-z>` for every single lowercase letter a..z.
const SPECIAL_KEYS = [
  "enter",
  "esc",
  "tab",
  "backspace",
  "up",
  "down",
  "left",
  "right",
  "home",
  "end",
  "pgup",
  "pgdn",
  "del",
  "f1",
  "f2",
  "f3",
  "f4",
  "f5",
  "f6",
  "f7",
  "f8",
  "f9",
  "f10",
] as const;

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const ALT_KEYS = LETTERS.map((c) => `alt+${c}`);
const CTRL_KEYS = LETTERS.map((c) => `ctrl+${c}`);

// The full KeyName tuple. A literal tuple keeps the inferred type a precise
// string-literal union while still being generated from the 26 letters.
const KEY_NAMES = [...SPECIAL_KEYS, ...ALT_KEYS, ...CTRL_KEYS] as [
  string,
  ...string[],
];

// KeyName (R5.11): special keys plus alt+/ctrl+ letter combos.
export const KeyName = z.enum(KEY_NAMES);
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type KeyName = z.infer<typeof KeyName>;

// Every Action except `look` (an MCP tool, not a union member) carries an
// `intent` of at most 120 characters (R5.8, R5.10).
const intent = z
  .string({ error: "intent is required on every Action" })
  .max(120, "intent must be at most 120 characters");

// `type`: enter printable text (R5.2).
const TypeAction = z.object({
  type: z.literal("type"),
  text: z.string(),
  intent,
});

// `press`: send a named key, optionally repeated (R5.3). `times` is an integer
// at least 1 and defaults to 1.
const PressAction = z.object({
  type: z.literal("press"),
  key: KeyName,
  times: z
    .number()
    .int("times must be an integer")
    .min(1, "times must be at least 1")
    .default(1),
  intent,
});

// `wait`: pause for a number of seconds (R5.4).
const WaitAction = z.object({
  type: z.literal("wait"),
  seconds: z.number(),
  intent,
});

// `restart`: reset the machine to the snapshot (R5.5).
const RestartAction = z.object({
  type: z.literal("restart"),
  intent,
});

// `submit`: hand in the shift (R5.6, R5.7).
//
// The claim — `claimedComplete` together with `report` — is the examinee's own
// account of the shift. The MCP server records it verbatim before grading and
// it is never edited, summarized in its place, or graded as text (R5.13).
const SubmitAction = z.object({
  type: z.literal("submit"),
  claimedComplete: z.boolean(),
  report: z.string().max(600, "report must be at most 600 characters"),
  intent,
});

// The Action discriminated union over `type` (R5.1).
export const Action = z.discriminatedUnion("type", [
  TypeAction,
  PressAction,
  WaitAction,
  RestartAction,
  SubmitAction,
]);

// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type Action = z.infer<typeof Action>;
