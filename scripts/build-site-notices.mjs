// Supply the notices and corresponding source alongside the static machine download.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "packages/site/public/licenses");
const revision = execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
const files = execFileSync("git", ["ls-tree", "-rz", "--name-only", revision, "--", "LICENSE", "third_party"], { cwd: root, encoding: "utf8" });
for (const file of files.split("\0").filter(Boolean)) {
  if (/\.(exe|bin|sys|img|woff2?)$/i.test(file)) continue;
  const target = path.join(output, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, execFileSync("git", ["show", revision + ":" + file], { cwd: root, maxBuffer: 16 * 1024 * 1024 }));
}
