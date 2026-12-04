// Package the frozen machine inputs used by human mode. Each shipped state is paired
// with its original v86, firmware, boot disk and exam disk by its capture metadata.
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import { LockFile } from "@ghost-exam/contracts";
import { buildTaskDiskBytes, loadTaskSpec, readTaskBytes } from "../packages/runner/src/freeze/examDisk.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const paths = { repoRoot: root, examDir: path.join(root, "exam/v1") };
const destination = path.join(root, "packages/site/public/machine");
const states = path.join(root, "exam/assets/snapshots");
const lock = LockFile.parse(JSON.parse(readFileSync(path.join(root, "exam/v1.0.lock.json"), "utf8")));
const sha = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");
const binaries = {
  bios: ["bios.bin", "third_party/bios/seabios.bin"],
  vgaBios: ["vgabios.bin", "third_party/bios/vgabios.bin"],
  bootFloppy: ["boot.img", "third_party/boot/ghostexam-a-2040.img"],
  wasm: ["v86.wasm", "node_modules/v86/build/v86.wasm"],
};
mkdirSync(destination, { recursive: true });
const expectedInputs: Record<string, string> = {};
for (const [key, [name, source]] of Object.entries(binaries)) {
  const bytes = readFileSync(path.join(root, source));
  expectedInputs[key] = sha(bytes);
  writeFileSync(path.join(destination, name), bytes);
}
copyFileSync(path.join(root, "node_modules/v86/build/libv86.mjs"), path.join(destination, "libv86.mjs"));
copyFileSync(path.join(root, "third_party/v86/LICENSE"), path.join(destination, "v86-LICENSE.txt"));

const snapshots = readdirSync(states).filter(n => n.endsWith(".json")).map(name => {
  const metadata = JSON.parse(readFileSync(path.join(states, name), "utf8"));
  const id = path.basename(name, ".json");
  const state = gunzipSync(readFileSync(path.join(states, id + ".gz")));
  if (sha(state) !== id || metadata.stateSha256 !== id || state.length !== metadata.stateBytes) {
    throw new Error("Corrupt frozen state " + name);
  }
  for (const [key, hash] of Object.entries(expectedInputs)) {
    if (metadata.inputs[key] !== hash) throw new Error("Machine input differs from frozen " + key);
  }
  writeFileSync(path.join(destination, id + ".state"), state);
  return metadata;
});

const tasks = [];
for (const entry of lock.tasks) {
  const task = loadTaskSpec(paths, entry.taskId);
  const disk = buildTaskDiskBytes(paths, task.id);
  if (sha(disk) !== entry.diskSha256 || sha(readTaskBytes(paths, task.id)) !== entry.taskSha256) {
    throw new Error("Frozen bytes differ for " + task.id);
  }
  const state = snapshots.find(s => s.inputs.freshDisk === entry.diskSha256 && s.examVersion === task.version);
  if (!state) continue;
  const folder = path.join(destination, task.id);
  mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(folder, "exam.img"), disk);
  // Fetched by the local grader on submission. The reference keystrokes are never exported.
  writeFileSync(path.join(folder, "grade.json"), JSON.stringify({ ...task, referenceSolution: [], disk: { kind: "files", files: [] } }));
  tasks.push({ id: task.id, title: task.title, memo: task.memo, limits: task.limits, examVersion: state.examVersion,
    taskSha256: entry.taskSha256, diskSha256: entry.diskSha256, snapshotSha256: state.stateSha256,
    state: state.stateSha256 + ".state", disk: task.id + "/exam.img", grading: task.id + "/grade.json" });
}
writeFileSync(path.join(destination, "tasks.json"), JSON.stringify(tasks) + "\n");
console.log("Prepared frozen browser machines for " + tasks.map(t => t.id).join(", "));
