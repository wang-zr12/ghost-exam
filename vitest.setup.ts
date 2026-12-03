import fc from "fast-check";

// Property tests default to 200 runs in CI; set PBT_RUNS to raise it locally
// (the steering docs suggest 1,000). Any non-positive or non-numeric value
// falls back to the default.
const parsed = Number.parseInt(process.env.PBT_RUNS ?? "", 10);
const numRuns = Number.isInteger(parsed) && parsed > 0 ? parsed : 200;

fc.configureGlobal({ numRuns });
