// This configuration only applies to the package manager root.
/** @type {import("eslint").Linter.Config} */
module.exports = {
  root: true,
  extends: ["@polyph/eslint-config/library.js"],
  ignorePatterns: ["apps/**", "packages/**"],
};
