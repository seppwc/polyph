/** @type {import("eslint").Linter.Config} */
module.exports = {
  root: true,
  extends: ["@polyph/eslint-config/library.js"],
  parser: "@typescript-eslint/parser",
  parserOptions: {
    project: true,
  },
  ignorePatterns: ["src/__tests__/golden/**"],
  overrides: [
    {
      files: ["src/__tests__/**/*.test.ts?(x)"],
      env: {
        browser: true,
      },
    },
  ],
};
