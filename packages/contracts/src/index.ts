// Package surface for @ghost-exam/contracts. Modules are re-exported as they
// land so downstream streams can use completed types now; task 5.2 finalizes
// the full barrel. No default export anywhere.
export const contractsPackageName = "@ghost-exam/contracts" as const;

export * from "./action.js";
export * from "./frame.js";
export * from "./task.js";
export * from "./trace.js";
export * from "./verdict.js";
