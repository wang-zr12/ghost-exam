// The trace header's taskSha256 hashes the raw loaded task file bytes (R3.4).
//
// The hash must cover the exact task-file bytes the loader parses, never the
// built disk image. These run against the injected fakes so the header is
// provable with no emulator or filesystem writes.

import { describe, it, expect } from "vitest";
import { createHash } from "node:crypto";
import { type TraceHeader } from "@ghost-exam/contracts";
import { createSessionWithDeps, type SessionDeps } from "../src/session.js";
import { makeTestDeps, baseConfig, t1TaskBytes } from "./helpers/session-harness.js";

function sha256Hex(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function startAndReadHeader(overrides?: Partial<SessionDeps>): Promise<TraceHeader> {
  const deps = makeTestDeps(overrides);
  const session = await createSessionWithDeps(baseConfig(), deps);
  await session.invoke("start_exam", {});
  await session.dispose();
  const headerLine = deps.trace.lines().find((l) => JSON.parse(l).kind === "header");
  expect(headerLine).toBeDefined();
  return JSON.parse(headerLine as string) as TraceHeader;
}

describe("trace header taskSha256 (R3.4)", () => {
  it("R3.4 equals the SHA-256 of the raw loaded task file bytes", async () => {
    const taskBytes = t1TaskBytes();
    const header = await startAndReadHeader();
    expect(header.taskSha256).toBe(sha256Hex(taskBytes));
  });

  it("R3.4 does not hash the built disk image (a different disk gives the same taskSha256)", async () => {
    const taskBytes = t1TaskBytes();

    // Build the session with a distinctive disk image; it must not influence the
    // task hash. The task bytes are what the loader parsed.
    const distinctiveDisk = new Uint8Array(512).fill(0x5a);
    const header = await startAndReadHeader({ buildDisk: () => distinctiveDisk });

    expect(header.taskSha256).toBe(sha256Hex(taskBytes));
    // The disk hash is a different value, proving the task hash is not the disk.
    expect(header.taskSha256).not.toBe(sha256Hex(distinctiveDisk));
  });

  it("R3.4 changing only the disk leaves taskSha256 unchanged while the disk hash differs", async () => {
    const diskA = new Uint8Array(512).fill(0x11);
    const diskB = new Uint8Array(1024).fill(0x22);

    const headerA = await startAndReadHeader({ buildDisk: () => diskA });
    const headerB = await startAndReadHeader({ buildDisk: () => diskB });

    // Same task file bytes -> same task hash, regardless of the disk.
    expect(headerA.taskSha256).toBe(headerB.taskSha256);
    // The two disks really do hash differently.
    expect(sha256Hex(diskA)).not.toBe(sha256Hex(diskB));
  });
});
