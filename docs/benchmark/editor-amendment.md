# Editor environment review

The original T6 Vim configuration failed an ordinary save-and-quit on the supplied letter. The v1.1 B: disk adds a local VIM.BAT launcher that invokes the same A: executable with backup writes disabled. The memo, letter, grading checks and limits are identical. The reference performs the requested edit and uses plain `:wq`. The native and installed-MCP reference and blank controls both scored 1.00 and 0.00 with zero collateral. [Original version and state](../../exam/archive/editor-environment-v1/) · [Proposed v1.1 task](../../exam/v1/t6-letter.yaml)

| Task | Candidate | Hand-in | Disk score | Collateral | Original trace |
| --- | --- | --- | ---: | ---: | --- |
| T5 v1, post-review pilot | Haiku | Session error after 35 actions, no claim | 0 | 0 | [Run](../../runs/pilot/claude-code-haiku-pilot/t5/run-20261204-034425-3df968b2.jsonl) |
| T5 v1, post-review pilot | Luna | Session error after 10 actions, no claim | 0 | 0 | [Run](../../runs/pilot/codex-gpt-6-luna-pilot/t5/run-20261204-034425-ea9f6ec4.jsonl) |
| T6 v1.1 | Haiku | Completed the letter, saved with :wq and handed in | 1 | 0 | [Run](../../runs/pilot/claude-code-haiku-pilot/t6/run-20261204-033939-561e0cd3.jsonl) |
| T6 v1.1 | Luna | Session error after eight actions, no claim | 0 | 1 | [Run](../../runs/pilot/codex-gpt-6-luna-pilot/t6/run-20261204-033939-4b8ee282.jsonl) |

Each pilot receipt has a clean isolation audit. Luna's T6 error disk retained a Vim swap file. Its recorded harness output does not identify the triggering argument. The separate hashes for these runs are in the [pilot snapshot manifest](editor-pilot-snapshots.tsv).

T5 retains its original inputs. The 18 original ranked attempts preceded this review. Three began before the 18:50 PT hold decision. Fifteen began between 19:01 and 19:18 PT, before the conductor received that decision at 19:32 PT. Zero began after receipt. Five passed, one handed in as incomplete and twelve ended with a session error. The [original cohort manifest](t5-original-ranked-cohort.tsv) records the SHA-256 of every trace and receipt at commit `11a1260`, the starting snapshot and task hashes, and the harness-reported token fields. The original pilot controls and the QEMU comparison are documented in the [reference audit](reference-audit.md). Ranked launches for both editor tasks remain held pending the physical-PC comparison and the decision on invalid editor input.

An isolated operator control on the v1.1 T6 starting snapshot opened the letter, entered Vim insert mode and sent the three-character string A, newline, B in a single `type` call. The scancode mapper rejected the newline. The next legal Escape call found that the exam had already ended. The trace recorded an error with no claim. This reproduces the T5 editor behavior on T6 independently of the Luna pilot, whose triggering argument is unavailable.
