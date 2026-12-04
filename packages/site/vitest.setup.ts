import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import fc from "fast-check";

// Property tests default to 200 runs (CI); set PBT_RUNS to raise it locally to the
// 1,000 the steering docs suggest. A non-positive or non-numeric value falls back.
const parsed = Number.parseInt(process.env.PBT_RUNS ?? "", 10);
const numRuns = Number.isInteger(parsed) && parsed > 0 ? parsed : 200;
fc.configureGlobal({ numRuns });

// Unmount React trees between tests so the jsdom document stays clean.
afterEach(() => {
  cleanup();
});
