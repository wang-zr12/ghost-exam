// Copy the Codex driver child (a .mjs not compiled by tsc) into dist so it runs
// next to its compiled sibling helpers. Cross-platform: uses node:fs only.
import { copyFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(here, "..");
const src = path.join(pkgRoot, "src", "harness", "codex-driver.mjs");
const destDir = path.join(pkgRoot, "dist", "harness");
const dest = path.join(destDir, "codex-driver.mjs");

mkdirSync(destDir, { recursive: true });
copyFileSync(src, dest);
process.stdout.write(`copied codex-driver.mjs -> ${path.relative(pkgRoot, dest)}\n`);
