// Package surface for @ghost-exam/contracts. Modules are re-exported as they
// land so downstream streams can use completed types now; task 5.2 finalizes
// the full barrel. No default export anywhere.
export const contractsPackageName = "@ghost-exam/contracts" as const;

export * from "./action.js";
export * from "./frame.js";
export * from "./task.js";

// Trace schema (R7.1–R7.13): schemas and their inferred types share one name
// via TS declaration merge, so each is re-exported once.
export {
  TraceHeader,
  TraceStep,
  TraceEnd,
  Outcome,
  Verdict,
  MomentType,
} from "./trace.js";

// Verdict derivation (R7.9): pure claim-versus-outcome helpers plus the
// agreement label type.
export {
  deriveAgreement,
  deriveClaimed,
  deriveActual,
  type Agreement,
} from "./verdict.js";
