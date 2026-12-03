---
inclusion: always
---

# Structure

```
.kiro/                 steering, specs, hooks, agents, settings (tracked; never gitignored)
packages/
  contracts/           shared types + zod schemas: task, trace, MCP tool contract, price table
  fat12/               build / read / rewrite FAT12 images (720K and 1.44M); isomorphic
  dos-machine/         v86 wrapper: boot, snapshot, screen model, paced keyboard, key map, settle, disk read
    src/node/          Node loader (benchmark, MCP server)
    src/browser/       browser loader (human mode, verified replay)
  exam/                task loader, disk builder, graders, moments detector, reference solutions; isomorphic
  mcp-server/          ghost-exam stdio MCP server, sessions, trace writer
  runner/              `ghost-exam` CLI: run, replay, pilot, index; provider adapters; budget guard
  site/                Vite + React static site
    src/human/         human mode (browser emulator, in-browser grading, trace export)
apps-1991/             ACME INVENTORY V2.1 BASIC source + seed data (CRLF)
exam/
  v1/                  task files (t1-receiving.yaml ...), fixtures
  v1.0.lock.json       frozen hashes (written once at the freeze, never edited by hand)
runs/                  the dataset: runs/<candidate>/<task>/<run-id>.jsonl, plus index.json (generated)
power/ghost-exam/      Kiro Power bundle
third_party/           boot image, BIOS, bwBASIC + DOS extender, fonts, NOTICES.md
scripts/               build-disks, build-index, build-site-data (Node scripts)
docs/                  design reference images and method notes (English)
```

## Rules
- **Generated files are never edited by hand.** These are `runs/index.json`, `packages/site/public/data/**` and `exam/v1.0.lock.json` (after the freeze). Regenerate them with their scripts.
- **Traces are append-only.** Never modify or delete a file under `runs/`.
- **Tests sit next to their code.** Use `packages/<pkg>/test/*.test.ts` and `*.property.test.ts`.
- **One owner per directory per stream** (see the HANDOFF). Shared files (the root `package.json`, `tsconfig.base.json`, `packages/contracts`) change only on `main`.
- **Task ids are stable:** `t1` … `t8`. A file name is the id plus a slug, for example `t3-discontinued.yaml`.
- **DOS file names are 8.3, upper case on the disk.**
