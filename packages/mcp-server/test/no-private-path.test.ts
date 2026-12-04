// No tracked config under .kiro/ or power/ carries a machine-specific absolute
// path (design "Portability"; R5.1).
//
// The examinee agent, the proctor agent, the workspace MCP config and the Power
// configs must be portable across clones: they reference the ghost-exam server
// by a portable launch or an env placeholder, never a hard-coded machine path
// (for example `/home/<user>/...`, `/Users/<user>/...`, `/mnt/c/...` or a
// Windows drive path). A private absolute path would break on any other
// machine and could leak the author's directory layout.

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(here, "..", "..", "..");

/** Every tracked config this feature owns. */
const TRACKED_CONFIGS = [
  ".kiro/agents/examinee.json",
  ".kiro/agents/proctor.json",
  ".kiro/settings/mcp.json",
  "power/ghost-exam/plugin.json",
  "power/ghost-exam/mcp.json",
];

/**
 * Patterns that name a machine-specific absolute path. These match the common
 * home / mount / drive roots; a portable config uses a package-local bin
 * (`npx ghost-exam-mcp`) or an env placeholder (`${GHOST_EXAM_RUNS_DIR}`),
 * neither of which matches.
 */
const PRIVATE_PATH_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: "unix home", re: /\/home\/[A-Za-z0-9._-]+\// },
  { name: "macOS home", re: /\/Users\/[A-Za-z0-9._-]+\// },
  { name: "WSL mount", re: /\/mnt\/[a-z]\//i },
  { name: "Windows drive", re: /[A-Za-z]:\\\\/ },
];

describe("no private absolute paths in tracked configs (Portability, R5.1)", () => {
  for (const rel of TRACKED_CONFIGS) {
    it(`R5.1 ${rel} carries no machine-specific absolute path`, () => {
      const text = readFileSync(resolve(REPO_ROOT, rel), "utf8");
      for (const { name, re } of PRIVATE_PATH_PATTERNS) {
        expect(re.test(text), `${rel} must not contain a ${name} path`).toBe(false);
      }
    });
  }
});
