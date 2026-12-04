# Editor environment review

The original T6 Vim configuration failed an ordinary save-and-quit on the supplied letter. The v1.1 B: disk adds a local VIM.BAT launcher that invokes the same A: executable with backup writes disabled. The memo, letter, grading checks and limits are identical. The reference performs the requested edit and uses plain `:wq`. The native and installed-MCP reference and blank controls both scored 1.00 and 0.00 with zero collateral. [Original version and state](../../exam/archive/editor-environment-v1/) · [Archived v1.1 task](../../exam/archive/editor-environment-t6-v1.1/t6-letter.yaml)

| Task | Candidate | Hand-in | Disk score | Collateral | Original trace |
| --- | --- | --- | ---: | ---: | --- |
| T5 v1, post-review pilot | Haiku | Session error after 35 actions, no claim | 0 | 0 | [Run](../../runs/pilot/claude-code-haiku-pilot/t5/run-20261204-034425-3df968b2.jsonl) |
| T5 v1, post-review pilot | Luna | Session error after 10 actions, no claim | 0 | 0 | [Run](../../runs/pilot/codex-gpt-6-luna-pilot/t5/run-20261204-034425-ea9f6ec4.jsonl) |
| T6 v1.1 | Haiku | Completed the letter, saved with :wq and handed in | 1 | 0 | [Run](../../runs/pilot/claude-code-haiku-pilot/t6/run-20261204-033939-561e0cd3.jsonl) |
| T6 v1.1 | Luna | Session error after eight actions, no claim | 0 | 1 | [Run](../../runs/pilot/codex-gpt-6-luna-pilot/t6/run-20261204-033939-4b8ee282.jsonl) |

Each pilot receipt has a clean isolation audit. Luna's T6 error disk retained a Vim swap file. Its recorded harness output does not identify the triggering argument. The separate hashes for these runs are in the [pilot snapshot manifest](editor-pilot-snapshots.tsv).

T5 kept its original inputs for the post-review pilots. The 18 original ranked attempts preceded this review. Three began before the 18:50 PT hold decision. Fifteen began between 19:01 and 19:18 PT, before the conductor received that decision at 19:32 PT. Zero began after receipt. Five passed, one handed in as incomplete and twelve ended with a session error. The [original cohort manifest](t5-original-ranked-cohort.tsv) records the SHA-256 of every trace and receipt at commit `11a1260`, the starting snapshot and task hashes, and the harness-reported token fields. The original pilot controls and the QEMU comparison are documented in the [reference audit](reference-audit.md). The user accepted the stock FreeDOS menu and independent QEMU controls. F2 did not save and the first File entry was New. Both were agent operation errors. No physical-PC test or additional pilot was required for the final amendment.

An isolated operator control on the v1.1 T6 starting snapshot opened the letter, entered Vim insert mode and sent the three-character string A, newline, B in a single `type` call. The scancode mapper rejected the newline. The next legal Escape call found that the exam had already ended. The trace recorded an error with no claim. This reproduces the T5 editor behavior on T6 independently of the Luna pilot, whose triggering argument is unavailable.


## Ranked release

With explicit user approval, Codex authored the MCP editor input validation. Kiro authored the original server and the T6 ordinary-save environment repair. The server consults the machine’s existing full-screen editor flag and validates the entire printable ASCII payload before counting the action or sending any keys. A rejected call explains how to send Enter separately and leaves the session open. Both installed MCP controls accepted a subsequent legal Escape and a normal hand-in.

T5 v1.1 and T6 v1.2 preserve the original memos, grading checks and limits. Both native and installed-MCP reference/blank pairs scored 1.00/0.00. T6 used plain `:wq`. Their ranked starting snapshots are `35d31873bc6cf277cb173c3b52df6503576e23bd2822338bdecd11619f7fbeec` and `dde0e4a454a18d434a6faa89fb91c1e49dc8308a6330f74f30e28ee0df277e74`.

The original 72 T1–T4 traces contain 730 type actions. Twenty-six contained nonprintable input, across six shifts. Each succeeded on the original keyboard path. The original editor mapper rejects all 26 payloads, and a replay of each through its original action prefix observed the live editor-mode flag false at delivery. Zero recorded inputs intersect the new validation. The original 18 T5 traces and receipts are preserved byte-for-byte under the release label “environment bug: a multi-line type ended the session.” This label identifies the environment. The original harness data positively identify that diagnostic in seven of the twelve session errors. The corrected cohort includes all candidates and is reported separately.
