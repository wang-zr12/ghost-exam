import js from "@eslint/js";
import tseslint from "typescript-eslint";
import importPlugin from "eslint-plugin-import";

// Flat config. The one rule the scaffold enforces is no-default-export across
// every package's source: all modules use named exports only (R1.9). Tests and
// config files are not linted here.
export default [
  {
    ignores: ["**/dist/**", "**/node_modules/**", "**/*.tsbuildinfo"],
  },
  js.configs.recommended,
  {
    files: ["packages/**/src/**/*.ts"],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: 2022,
        sourceType: "module",
      },
    },
    plugins: {
      import: importPlugin,
    },
    rules: {
      "import/no-default-export": "error",
      // Let TypeScript own unused-var reporting; the base rule misfires on TS.
      "no-unused-vars": "off",
      // TypeScript resolves Node, browser and type-only globals per workspace.
      "no-undef": "off",
    },
  },
  {
    // These renderers intentionally normalize VGA NUL cells to spaces.
    files: ["packages/dos-machine/src/screen.ts", "packages/mcp-server/src/screen.ts"],
    rules: { "no-control-regex": "off" },
  },
  {
    // A Zod schema and its inferred TypeScript type share an exported name.
    files: ["packages/runner/src/contracts.ts", "packages/site/src/human/pick/taskManifest.ts"],
    rules: { "no-redeclare": "off" },
  },
];
