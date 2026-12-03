# ACME INVENTORY V2.1

A stand-in inventory program written for Ghost Exam in 2026, in a GW-BASIC
style. It runs on the bundled Bywater BASIC (bwBASIC) 2.61 under FreeDOS. ACME
Hardware is a placeholder, not a real store.

## Files

- `INVENT.BAS` - the program source (CRLF, upper-case UI, a 1991 look).
- `INVENT.BAT` - the launcher. Typing `INVENT` at the `B:\>` prompt runs
  `BWBASIC INVENT.BAS` (fixture assumption A1 in the copy deck).
- `INVENT.DAT` - the seed inventory, 24 records, generated from the canonical
  seed in `packages/exam/src/seed.ts`. Regenerate it from that source; never
  hand-edit it.

## Data format

One record per line, `NAME,QTY,PRICE`, CRLF line endings, a trailing CRLF:

```
LONG HANDLE SHOVEL,12,14.95
CROWBAR 36 IN,8,11.49
```

`NAME` is upper case with no commas or quotes (the seed rules guarantee this,
so the comma split is unambiguous). `PRICE` always has two decimals. The disk
is the ground truth: the program loads the file at start, and rewrites the
whole file and `CLOSE`s it after every ADD, EDIT or DELETE.

## Menu

`1) ADD ITEM  2) LIST ITEMS  3) EDIT ITEM  4) DELETE ITEM  5) QUIT`

- **ADD** validates quantity and price with a string read plus `VAL`. Anything
  that is not a plain number (for example `$4.50`) prints
  `*** INVALID NUMBER ***` and re-prompts.
- **LIST** shows 10 per page with `-- MORE -- PRESS ENTER (Q TO QUIT)` and ends
  with `TOTAL RECORDS: n`.
- **EDIT** shows the record, then asks each field; Enter keeps the old value.
- **DELETE** shows the record, then asks `DELETE THIS RECORD? (Y/N) [Y]`. Enter
  means Y. Remaining records are renumbered (a deliberate, realistic trap).
- **QUIT** runs `SYSTEM` to return to DOS.

## Notes for the emulator integration (WP2)

The source targets standard GW-BASIC `IF ... THEN ...` semantics (everything
after `THEN` on a line is conditional). The menu dispatch avoids compound
`THEN ... : GOTO` clauses so it behaves the same under either reading. Confirm
the five menu paths, the `$4.50` re-prompt and the DELETE renumber on the
bundled bwBASIC, and report any statement the interpreter rejects so the source
can be adjusted (the app wins over copy where they disagree).
