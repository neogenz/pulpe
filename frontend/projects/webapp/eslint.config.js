// @ts-check
const tseslint = require("typescript-eslint");
const rootConfig = require("../../eslint.config.js");

module.exports = tseslint.config(
  ...rootConfig,
  {
    files: ["**/*.ts"],
    rules: {
      "@angular-eslint/directive-selector": [
        "error",
        {
          type: "attribute",
          prefix: "pulpe",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "error",
        {
          type: "element",
          prefix: "pulpe",
          style: "kebab-case",
        },
      ],
    },
  },
  {
    files: ["**/feature/design-system/design-system-page.ts"],
    rules: {
      "boundaries/dependencies": "off",
    },
  },
);
