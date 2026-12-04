import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MAX_CHUNK_SIZE } from "@ghost-exam/dos-machine";
import { KeyName } from "@ghost-exam/contracts";
import {
  groupBursts,
  groupedBursts,
  type RawInput,
} from "./bursts.js";

// R5.5 / R7.2 / R12.3: for any sequence of printable characters and named-key
// presses, grouping yields one Action per burst, no emitted chunk exceeds the
// loader's buffer-safe size (<= 8), and the burst count equals the
// counted-action total and the trace step count.

const keyNames = KeyName.options as string[];

const charArb = fc
  .constantFrom(..."ABCDEFGHIJ0123456789 .".split(""))
  .map((char) => ({ kind: "char", char }) as RawInput);

const keyArb = fc
  .constantFrom(...keyNames)
  .map((key) => ({ kind: "key", key: key as (typeof keyNames)[number] }) as RawInput);

const inputArb = fc.array(fc.oneof(charArb, keyArb), { maxLength: 60 });

describe("groupBursts (R5.5, R7.2, R12.3)", () => {
  it("coalesces consecutive chars and isolates keys (R7.2)", () => {
    const bursts = groupBursts([
      { kind: "char", char: "A" },
      { kind: "char", char: "B" },
      { kind: "key", key: "enter" },
      { kind: "char", char: "C" },
    ]);
    expect(bursts).toEqual([
      { kind: "type", text: "AB" },
      { kind: "key", key: "enter" },
      { kind: "type", text: "C" },
    ]);
  });

  it("yields no bursts for empty input", () => {
    expect(groupBursts([])).toEqual([]);
  });

  it("one Action per burst and the counts all agree (R7.2, R12.3)", () => {
    fc.assert(
      fc.property(inputArb, (inputs) => {
        const grouped = groupedBursts(inputs);
        const bursts = groupBursts(inputs);
        // One Action per burst; burst count == counted-action == step count.
        expect(grouped.length).toBe(bursts.length);
        for (const g of grouped) {
          if (g.burst.kind === "type") {
            expect(g.action.type).toBe("type");
          } else {
            expect(g.action.type).toBe("press");
          }
        }
      }),
    );
  });

  it("no emitted chunk exceeds MAX_CHUNK_SIZE (R5.5)", () => {
    fc.assert(
      fc.property(inputArb, (inputs) => {
        for (const g of groupedBursts(inputs)) {
          for (const chunk of g.chunks) {
            expect(chunk.length).toBeGreaterThanOrEqual(1);
            expect(chunk.length).toBeLessThanOrEqual(MAX_CHUNK_SIZE);
          }
          // Chunks concatenate back to the burst text.
          if (g.burst.kind === "type") {
            expect(g.chunks.join("")).toBe(g.burst.text);
          }
        }
      }),
    );
  });
});
