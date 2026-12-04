import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

// The site keeps its tests next to the code it covers (src/**). Components need a
// DOM, so the environment is jsdom; jest-dom matchers are registered in the setup
// file. Property tests honour PBT_RUNS (200 in CI, 1,000 locally) through the same
// setup file.
export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
    setupFiles: ["./vitest.setup.ts"],
  },
});
