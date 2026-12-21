import js from "@eslint/js";
import globals from "globals";

export default [
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "artifacts/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  js.configs.recommended,
  {
    files: [
      "app.js",
      "domain.mjs",
      "storage.mjs",
      "motion.mjs",
      "client/**/*.mjs",
      "sw.js",
    ],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["server.js", "scripts/**/*.mjs", "tests/**/*.mjs", "*.config.mjs"],
    languageOptions: { globals: globals.node },
  },
  { files: ["sw.js"], languageOptions: { globals: globals.serviceworker } },
  {
    files: ["tests/**/*.spec.mjs"],
    languageOptions: { globals: globals.browser },
  },
  { files: ["server.js"], languageOptions: { sourceType: "commonjs" } },
  {
    rules: {
      "no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
    },
  },
];
