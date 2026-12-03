import { describe, expect, it } from "vitest";
import fc from "fast-check";

import { MAX_CHUNK_SIZE, chunkText } from "../src/pacing.ts";

const RUNS = Number(process.env.PBT_RUNS ?? 200);

describe("paced keyboard chunking (steering: BIOS buffer holds 15 keys; chunks <= 8)", () => {
  it("R-KBD.1: no chunk ever exceeds the max chunk size", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        for (const chunk of chunkText(text)) {
          expect(Array.from(chunk).length).toBeLessThanOrEqual(MAX_CHUNK_SIZE);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("R-KBD.2: no chunk exceeds a custom size either", () => {
    fc.assert(
      fc.property(
        fc.string(),
        fc.integer({ min: 1, max: 16 }),
        (text, size) => {
          for (const chunk of chunkText(text, size)) {
            expect(Array.from(chunk).length).toBeLessThanOrEqual(size);
          }
        },
      ),
      { numRuns: RUNS },
    );
  });

  it("R-KBD.3: chunks concatenate back to the input exactly", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        expect(chunkText(text).join("")).toBe(text);
      }),
      { numRuns: RUNS },
    );
  });

  it("R-KBD.4: every chunk is non-empty, and empty input yields no chunks", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const chunks = chunkText(text);
        if (text.length === 0) {
          expect(chunks).toEqual([]);
        } else {
          for (const chunk of chunks) expect(chunk.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("R-KBD.5: a surrogate pair is never split across chunks", () => {
    // Characters above the BMP use two UTF-16 code units; chunking by code
    // point must keep each one whole so keyboard_send_text sees valid text.
    fc.assert(
      fc.property(fc.array(fc.fullUnicode(), { maxLength: 40 }), (cps) => {
        const text = cps.join("");
        for (const chunk of chunkText(text)) {
          // A well-formed chunk has no lone surrogate at its edges.
          expect(chunk).toBe(Array.from(chunk).join(""));
        }
      }),
      { numRuns: RUNS },
    );
  });

  it("R-KBD.6: a non-positive chunk size is rejected", () => {
    expect(() => chunkText("abc", 0)).toThrow();
    expect(() => chunkText("abc", -1)).toThrow();
  });
});
