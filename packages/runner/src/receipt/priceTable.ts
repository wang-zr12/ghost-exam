// Load the PriceTable the runner uses to compute apiEquivalentUsd.
//
// The price table is a dated, sourced JSON file keyed by model id. When no file
// is provided the runner uses an empty table, so every model prices to null and
// is simply excluded from cost-per-pass (R14.2) — never a guessed number.

import { readFileSync } from "node:fs";
import { PriceTable, type PriceTable as PriceTableT } from "../contracts.js";
import { RunnerError } from "../util/errors.js";

export function emptyPriceTable(): PriceTableT {
  return {};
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
