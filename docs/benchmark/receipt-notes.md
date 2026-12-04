# Receipt notes

The two release-snapshot Codex Luna pilots below ran with Codex CLI 0.173.0. The operator passed a stale version string to the runner, so their trace headers and receipts display 0.171.0. Both pilots used the same release snapshot as the ranked T1 runs. Both passed their disk checks with a clean tool audit. Pilot results are excluded from ranked statistics.

| Task | Pilot |
| --- | --- |
| T2 Price correction | [run-20261204-013011-004f6b01](../../runs/pilot/codex-gpt-6-luna-pilot/t2/run-20261204-013011-004f6b01.receipt.json) |
| T3 Discontinued items | [run-20261204-013129-dd3d5164](../../runs/pilot/codex-gpt-6-luna-pilot/t3/run-20261204-013129-dd3d5164.receipt.json) |

The runner pinned medium reasoning effort on all three ranked Astra T1 runs. The original receipt schema did not include an effort field. The versioned launcher and its app-server turn parameters record how the setting was applied. [Codex launcher](../../packages/runner/src/harness/codex-launch.ts)

All 18 graded T1 receipts have a null API-equivalent cost. The ranked launcher used subscriptions and had no default price table for these attempts. Token counts are available where the harness reported them. Cost per pass uses only priced passes, so these T1 attempts contribute to the pass totals and carry no price estimate. A null estimate does not represent a charge of zero.

## Editor and keyboard behavior

Three Kiro auto shifts on T5 ended after 12 actions with a runner error. The text tool received a multiline string, and the keyboard mapper rejected the newline. Each trace has a disk grade and no hand-in. All three attempts count in the results. [T5 traces and receipts](../../runs/kiro-auto/t5/)

Both named calibration pilots on frozen T6 reached Vim error E212 while saving. In independent verification, opening the supplied letter in Vim and using an ordinary save-and-quit failed. Setting both Vim backup options off before editing allowed the same save to pass the reference checks with zero collateral. The frozen official reference also passes. [Frozen task](../../exam/v1/t6-letter.yaml)
