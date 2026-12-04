# Receipt notes

The two release-snapshot Codex Luna pilots below ran with Codex CLI 0.173.0. The operator passed a stale version string to the runner, so their trace headers and receipts display 0.171.0. Both pilots used the same release snapshot as the ranked T1 runs. Both passed their disk checks with a clean tool audit. Pilot results are excluded from ranked statistics.

| Task | Pilot |
| --- | --- |
| T2 Price correction | [run-20261204-013011-004f6b01](../../runs/pilot/codex-gpt-6-luna-pilot/t2/run-20261204-013011-004f6b01.receipt.json) |
| T3 Discontinued items | [run-20261204-013129-dd3d5164](../../runs/pilot/codex-gpt-6-luna-pilot/t3/run-20261204-013129-dd3d5164.receipt.json) |

The runner pinned medium reasoning effort on all three ranked Astra T1 runs. The original receipt schema did not include an effort field. The versioned launcher and its app-server turn parameters record how the setting was applied. [Codex launcher](../../packages/runner/src/harness/codex-launch.ts)

All 18 graded T1 receipts have a null API-equivalent cost. The ranked launcher used subscriptions and had no default price table for these attempts. Token counts are available where the harness reported them. Cost per pass uses only priced passes, so these T1 attempts contribute to the pass totals and carry no price estimate. A null estimate does not represent a charge of zero.
