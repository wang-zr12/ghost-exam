import { describe, it, expect } from "vitest";
import { loadRuntimeBinaries, loadAcmeProgram } from "../src/node/load-assets.js";
import { examDiskFiles } from "../src/disk-builder.js";

describe("node asset loader", () => {
  it("L1 loads real binaries and program, assembling the base file list", () => {
    const binaries = loadRuntimeBinaries();
    const program = loadAcmeProgram();
    expect(binaries.bwbasic.length).toBeGreaterThan(1000);
    expect(binaries.dos4gw.length).toBeGreaterThan(1000);
    expect(program.inventBas.length).toBeGreaterThan(100);
    const files = examDiskFiles({ taskId: "t1", binaries, program });
    const byPath = Object.fromEntries(files.map((f) => [f.path, f.bytes.length]));
    expect(byPath["BWBASIC.EXE"]).toBe(binaries.bwbasic.length);
    expect(byPath["INVENT.DAT"]).toBe(574);
    // The .BAS must carry CRLF line endings (DOS text).
    const bas = new TextDecoder().decode(program.inventBas);
    expect(bas).toContain("\r\n");
    expect(bas).not.toMatch(/[^\r]\n/);
  });
});
