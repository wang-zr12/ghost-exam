// SHA-256 over bytes. The runner is Node-only, so node:crypto is allowed here
// (unlike the isomorphic packages). Used by the freeze gate and verify-lock.

import { createHash } from "node:crypto";

export function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}
