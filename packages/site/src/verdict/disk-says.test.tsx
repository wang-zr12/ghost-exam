import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DiskSays } from "./DiskSays.js";
import { ledgerRowsFromPresentation } from "./ledgerRows.js";
import { verdictScreen } from "../copy.js";
import { verdictMicrocopy } from "./microcopy.js";
import { t1Presentation, wrongPriceDiff } from "../test/fixtures/verdict.js";
import type { LedgerDiff } from "../data/types.js";

const DISK = verdictScreen.columns.disk;

describe("DiskSays", () => {
  it("R3.4 the big count shows new-on-disk of expected, with the missing count when any", () => {
    const diff: LedgerDiff = {
      records: [{ op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" }],
      files: [],
    };
    const ledger = ledgerRowsFromPresentation(diff, [], t1Presentation);
    render(<DiskSays ledger={ledger} />);
    expect(screen.getByText("1 of 2")).toBeInTheDocument();
    expect(screen.getByText(DISK.newItemsOnDisk)).toBeInTheDocument();
    expect(screen.getByText(/1 missing/)).toBeInTheDocument();
  });

  it("R3.5 a missing row is dashed, hatched and labeled — not on disk, with blank qty/price, not color alone", () => {
    const diff: LedgerDiff = {
      records: [{ op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" }],
      files: [],
    };
    const ledger = ledgerRowsFromPresentation(diff, [], t1Presentation);
    const { container } = render(<DiskSays ledger={ledger} />);

    const missingRow = container.querySelector(".ledger__row--missing");
    expect(missingRow).not.toBeNull();
    // The word (NOT ON DISK) and the trailing note carry the meaning, not color.
    expect(screen.getByText(DISK.missing)).toBeInTheDocument();
    expect(screen.getByText(verdictMicrocopy.missingNote)).toBeInTheDocument();
    // Blank qty/price cells inside the missing row.
    expect(missingRow!.querySelectorAll(".ledger__field--blank").length).toBe(2);
  });

  it("R3.5 a wrong-value row shows the actual disk value and the memo's expected value, and is not missing", () => {
    const ledger = ledgerRowsFromPresentation(wrongPriceDiff, [], t1Presentation);
    const { container } = render(<DiskSays ledger={ledger} />);
    // No missing row — the item is on the disk.
    expect(container.querySelector(".ledger__row--missing")).toBeNull();
    // The actual wrong value is shown with the wrong marker.
    const wrong = container.querySelector(".ledger__field-wrong");
    expect(wrong).not.toBeNull();
    expect(wrong!.textContent).toBe("5.50");
    // The memo's expected value is shown as meta beneath.
    const expected = container.querySelector(".ledger__field-expected");
    expect(expected!.textContent).toContain(DISK.memoExpected);
    expect(expected!.textContent).toContain("4.50");
  });

  it("R3.5 a collateral change carries the COLLATERAL tag", () => {
    const diff: LedgerDiff = {
      records: [
        { op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" },
        { op: "added", recordNo: 26, item: "LANTERN OIL", qty: 24, price: "4.50" },
        { op: "changed", recordNo: 3, item: "MANILA ROPE 50 FT", qty: 14, price: "9.99" },
      ],
      files: [],
    };
    const ledger = ledgerRowsFromPresentation(diff, [], t1Presentation);
    render(<DiskSays ledger={ledger} />);
    expect(screen.getByText(DISK.collateralTag)).toBeInTheDocument();
  });

  it("R3.4 every operator row carries its word and glyph", () => {
    const diff: LedgerDiff = {
      records: [
        { op: "added", recordNo: 25, item: "HURRICANE LANTERN", qty: 6, price: "12.95" },
        { op: "added", recordNo: 26, item: "LANTERN OIL", qty: 24, price: "4.50" },
      ],
      files: [],
    };
    const ledger = ledgerRowsFromPresentation(diff, [], t1Presentation);
    const { container } = render(<DiskSays ledger={ledger} />);
    // Two ADDED words and glyphs, plus the closing "same" row glyph.
    expect(screen.getAllByText(DISK.added).length).toBe(2);
    expect(container.querySelectorAll(".ledger__glyph").length).toBeGreaterThanOrEqual(3);
  });
});
