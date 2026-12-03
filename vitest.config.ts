import { defineConfig } from "vitest/config";

// `test` (default mode) runs the whole suite once, excluding @slow-tagged tests.
// `test:slow` (vitest --mode slow) runs only @slow-tagged tests. The split is by
// test name so the same file can hold both fast and slow tests. The pattern is a
// plain JS regex, so it is cross-platform (no shell-specific npm script).
export default defineConfig(({ mode }) => {
  const slow = mode === "slow";
  return {
    test: {
      include: [
        "packages/**/test/**/*.test.ts",
        "scripts/**/test/**/*.test.ts",
      ],
      // Negative lookahead excludes @slow by default; the positive pattern keeps
      // only @slow in slow mode.
      testNamePattern: slow ? "@slow" : "^(?!.*@slow)",
      setupFiles: ["./vitest.setup.ts"],
    },
  };
});
