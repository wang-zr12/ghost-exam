# Human baseline intake

After the release is live, the project author and a first-time DOS user each take each task once. Confirm consent to publish the frames, actions and verbatim shift report. Confirm the friend has not seen the plan and that the first-time DOS label describes their experience. Keep personal information out of the shift report.

Use the deployed `/exam/t1?baseline=author` or `/exam/t1?baseline=friend` route. Replace `t1` with the assigned task. After hand-in, select **Download trace** and give the original JSONL to the operator. The share text and PNG contain only the result and do not enter the dataset.

Record the deployed revision and time alongside each incoming download. In browser release `79fbdbc`, a T5 reference shift lost capitals, spaces and menu input in FreeDOS EDIT. Preserve any human download from that release with its provenance. The subsequent browser keyboard repair does not change the ranked tasks or the agent input path.

From the release checkout, use the matching role and the original download path.

```sh
node --import tsx scripts/import-human-baseline.ts author /path/to/download.jsonl
```

The importer checks the participant label, frozen task, snapshot, action history, disk verdict and stop reason. It prints the destination and digest and reserves a single attempt per participant and task. Review consent and the exact file, then commit the downloaded trace. Run `npx --no-install ghost-exam index` to rebuild the index from committed evidence. Commit the generated index and build the site. An ordinary visitor's shift stays local.

The leaderboard labels the project author and the first-time DOS user separately. Their browser records have no harness receipt, tool audit, token counts or cost. The agent cohort and its per-run snapshot manifest continue to count ranked agent shifts only.
