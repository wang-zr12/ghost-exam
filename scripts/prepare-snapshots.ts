// Install the release states in the MCP server's local cache. A second clone
// must restore the same state as the ranked runs, even on its first start_exam.
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { computeSnapshotKey, createSnapshotOperator } from "../packages/mcp-server/src/snapshot-operator.js";
import { buildTaskDiskBytes } from "../packages/runner/src/freeze/examDisk.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const paths = { repoRoot: root, examDir: path.join(root, "exam/v1") };
const states = path.join(root, "exam/assets/snapshots");
const cacheDir = process.env.GHOST_EXAM_SNAPSHOT_DIR || path.join(root, "node_modules/.cache/ghost-exam/snapshots");
const read = (file: string) => readFileSync(path.join(root, file));
const machine = {
  bootFloppy: read("third_party/boot/ghostexam-a-2040.img"),
  bios: read("third_party/bios/seabios.bin"),
  vgaBios: read("third_party/bios/vgabios.bin"),
  wasm: read("node_modules/v86/build/v86.wasm"),
};

for (const file of readdirSync(states).filter(file => file.endsWith(".json")).sort()) {
  const meta = JSON.parse(readFileSync(path.join(states, file), "utf8"));
  const id = path.basename(file, ".json");
  const inputs = { ...machine, taskId: meta.taskId, examVersion: meta.examVersion, freshDisk: buildTaskDiskBytes(paths, meta.taskId) };
  if (computeSnapshotKey(inputs) !== meta.key || id !== meta.stateSha256) {
    throw new Error("Release snapshot inputs differ for " + file);
  }
  const snapshot = createSnapshotOperator({
    cacheDir,
    async generate() {
      const bytes = gunzipSync(readFileSync(path.join(states, id + ".gz")));
      if (bytes.length !== meta.stateBytes || createHash("sha256").update(bytes).digest("hex") !== id) {
        throw new Error("Release snapshot bytes differ for " + file);
      }
      return Uint8Array.from(bytes).buffer;
    },
  });
  const installed = await snapshot.obtain(inputs);
  if (installed.stateSha256 !== id) {
    throw new Error("A different local snapshot occupies " + path.join(cacheDir, meta.key) +
      ". Move that generated cache entry aside and rerun npm run exam:prepare.");
  }
  console.log("Verified release state " + id.slice(0, 12) + " for " + meta.taskId + " machine inputs.");
}
