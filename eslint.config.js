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
    },
  },
];
