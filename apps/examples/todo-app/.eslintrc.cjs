/** @type {import("eslint").Linter.Config} */
module.exports = {
  root: true,
  extends: ["@polyph/eslint-config/library.js"],
  env: {
    es2022: true,
    browser: true,
  },
  parser: "@typescript-eslint/parser",
  parserOptions: {
    project: true,
  },
};
