# Contracts fixtures

## `example-trace.jsonl`

A **synthetic**, known-valid Trace used as design handoff evidence (R13).

- **Entirely synthetic.** Every field is fabricated for design work. The run id,
  candidate label and report are marked `SYNTHETIC`, the SHA-256 fields are
  placeholders (all `0`s and all `1`s), and there are no secrets.
- **Shape.** One `header` line, five `step` lines, one `end` line, newline
  delimited. `decodeTrace` accepts it against the exported `TraceHeader`,
  `TraceStep` and `TraceEnd` schemas.
- **Complete reference.** The `end` line exercises every `moments` type and sets
  a non-`no-claim` `verdict.agreement` (an `overclaim`: said done, the disk
  disagreed), so downstream design has one trace that lights up every state.
- **Handoff (R13.5).** Codex hands this fixture to Claude as the known-valid
  Trace for design of the Verdict screen and replay. It is design handoff
  evidence only and is **never** written under `runs/`.

Validated by `packages/contracts/test/example-trace.test.ts`. Do not edit it by
hand to match a schema change; regenerate it so it stays schema-valid.
