// Load the PriceTable the runner uses to compute apiEquivalentUsd.
//
// The price table is a dated, sourced JSON file keyed by model id. When no file
// is provided the runner uses the standard table (the published list prices
// checked on its `asOf` date), so a future subscription run prices its reported
// model when that model is in the table and prices to null otherwise — never a
// guessed number. `emptyPriceTable()` stays available for tests that want every
// model to price to null.

import { readFileSync } from "node:fs";
import { PriceTable, type PriceTable as PriceTableT } from "../contracts.js";
import { RunnerError } from "../util/errors.js";
import { standardPriceTable } from "./standardPriceTable.js";

export function emptyPriceTable(): PriceTableT {
  return {};
}

// The default table used by `run` and `pilot` when no `--price-table` file is
// given: the versioned standard table. A model absent from it still prices to
// null, so nothing is ever guessed.
export function defaultPriceTable(): PriceTableT {
  return standardPriceTable;
}

export function loadPriceTable(filePath: string): PriceTableT {
  let text: string;
  try {
    text = readFileSync(filePath, "utf8");
  } catch {
    throw new RunnerError(`price table not found at ${filePath}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new RunnerError(`price table at ${filePath} is not valid JSON`);
  }
  const result = PriceTable.safeParse(json);
  if (!result.success) {
    throw new RunnerError(
      `price table at ${filePath} is invalid: ${result.error.message}`,
    );
  }
  return result.data;
}
