// Copy a consented participant's unmodified browser download into the working tree.
// Run from the verified release checkout. Committing and indexing are separate steps.
import { mkdir, open, readFile, rmdir, unlink } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { decodeTrace } from "@ghost-exam/contracts";
import { gitCommittedReader } from "../packages/runner/src/index/load.js";
import { validateHumanBaseline } from "../packages/runner/src/index/humanBaseline.js";

const [role, download, ...extra] = process.argv.slice(2);
if (!["author", "friend"].includes(role) || !download || extra.length) {
  throw Error("Usage: node --import tsx scripts/import-human-baseline.ts <author|friend> <download.jsonl>");
}
const root = fileURLToPath(new URL("../", import.meta.url));
const bytes = await readFile(download);
const trace = decodeTrace(bytes.toString("utf8"));
const { taskId, runId } = trace.header;
const directory = "human-" + role;
const reader = gitCommittedReader(root);
validateHumanBaseline(reader, trace, directory, taskId, runId);
const relative = `runs/${directory}/${taskId}`;
if (reader.list(relative).length) throw Error("A baseline is already committed for this participant and task");

const parent = path.join(root, "runs", directory);
await mkdir(parent, { recursive: true });
const destination = path.join(root, relative);
await mkdir(destination); // Exclusive reservation, including concurrent intake of different run IDs.
const target = path.join(destination, runId + ".jsonl");
try {
  const handle = await open(target, "wx");
  try {
    await handle.writeFile(bytes);
  } catch (error) {
    await unlink(target);
    throw error;
  } finally {
    await handle.close();
  }
} catch (error) {
  await rmdir(destination).catch(() => {});
  throw error;
}
console.log(`${relative}/${runId}.jsonl  sha256=${createHash("sha256").update(bytes).digest("hex")}`);
