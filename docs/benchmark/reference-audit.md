# Reference review

## T1 through T4

| Task | What the reference does | What the examinee has to discover |
| --- | --- | --- |
| T1 Receiving | Runs INVENT, adds two records through the normal menu, then quits. | The memo gives both names, quantities and prices. |
| T2 Price correction | Uses Edit on records 2, 11 and 22. Enter retains each current name and quantity. | LIST displays those numbers beside CROWBAR 36 IN, CLAW HAMMER 16 OZ and BOLT CUTTER 24 IN on three pages. The reference uses fixture knowledge and omits the lookup. |
| T3 Discontinued | Uses Delete on records 23, 16, 14 and 6, in descending order so that later targets keep their numbers. | LIST identifies BLACK SPRAY PAINT, KITCHEN MATCHES, SKELETON KEY BLANK and CARBIDE LAMP. The reference already knows those indices and omits the lookup. |
| T4 Night backup | Uses ordinary DOS commands to create BACKUP and copy INVENT.DAT to `BACKUP\INV1031.DAT`. | The memo gives the source and destination. |

All 24 record numbers and names appear in the three LIST frames at steps 4–6 of the original Haiku T5 trace. Those steps use the same initial disk as T2 and T3. The reference lengths for T2 and T3 therefore describe a known solution. A first-time examinee also has to find the records. The four references use ordinary inventory and DOS commands and contain no editor configuration overrides. [Numbered LIST frames](../../runs/pilot/claude-code-haiku-pilot/t5/run-20261204-014639-34e02012.jsonl)

## T5 original environment

The operator replayed each original tool action on its recorded start state. All 52 action payloads and all document and menu text matched. Twenty-eight of 40 Haiku frames and ten of 12 Luna frames had identical text in all 25 rows. Every difference in the remaining 14 frames was confined to the status clock in the last row. A second implementation used QEMU 10.2.1, PS/2 key events, FreeDOS EDIT 0.6, the same A: image and a fresh copy of the same T5 B: image. It reproduced these behaviors.

- Haiku opened a named file and the typed names appeared in the document. F2 left the document onscreen. Alt+F opened File, and Enter selected New. The later menu sequence opened Print Setup. Its final floppy contained no reorder file.
- Luna opened EDIT without a filename. Typing BRASS PADLOCK on the empty editor desktop produced no document text. Its final floppy also contained no reorder file.
- A positive control opened EDIT REORDER.TXT, typed the names, selected Save from the File menu, then exited. On the exam machine and on the independent QEMU PC, the frozen grader scored the saved disk 1.00 with zero collateral. Both original pilot sequences scored 0.00 with zero collateral on QEMU.

The shipped editor's MENUS.C defines File → New as the first menu item, gives Save and Save As no function-key accelerator, and lists Printer Setup separately. QEMU exercises a second emulated PC. The bare-metal comparison is outstanding. [Original editor source](../../third_party/boot/sources/edit06.zip) · [Haiku pilot](../../runs/pilot/claude-code-haiku-pilot/t5/run-20261204-014639-34e02012.jsonl) · [Luna pilot](../../runs/pilot/codex-gpt-6-luna-pilot/t5/run-20261204-014639-689bd436.jsonl)

The 18 original ranked T5 attempts remain available as one cohort under environmental review. Five passed, one explicitly handed in incomplete work, and 12 ended with an error and no claim. They preceded closure of the editor review. The accompanying manifests identify the original ranked snapshots and preserve the four original editor-pilot labels outside the traces and receipts. [Ranked snapshot provenance](ranked-snapshots-original.tsv) · [Pilot labels](editor-pilot-labels.tsv)

## Unsupported multiline text

The examinee interface describes `type` as printable text. An isolated test opened a named file in EDIT and sent a three-character string containing a newline. The keyboard mapper returned an error and the session rejected the subsequent Escape because the attempt had ended. A separate shell test accepted the same payload. Four original Claude T5 runs, three original Kiro T5 runs and the post-review Haiku T5 pilot contain the unsupported-newline diagnostic. The five original Codex T5 error logs omit the triggering arguments. Their cause remains unverified. This input case is distinct from the F2 and Alt+F behavior reproduced on the independent PC. [Tool contract](../../packages/contracts/src/mcp.ts)
