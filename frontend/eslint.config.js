// @ts-check
const path = require("path");
const eslint = require("@eslint/js");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");
const boundaries = require("eslint-plugin-boundaries");

module.exports = tseslint.config(
  {
    ignores: ["**/*.d.ts"],
  },
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      // Simple import ordering that's fully auto-fixable
      "@typescript-eslint/consistent-type-imports": [
        "error",
        {
          prefer: "type-imports",
          fixStyle: "inline-type-imports",
        },
      ],
    },
  },
  {
    files: ["projects/**/src/app/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      // Zod's named `z` export reifies every locale under esbuild. The ESM
      // namespace keeps default English errors and lets unused locales shake.
      "no-restricted-syntax": [
        "error",
        {
          selector:
            ":matches(ImportDeclaration[source.value='zod'], ImportDeclaration[source.value='zod/v4']) > ImportSpecifier[imported.name='z']",
          message:
            "Use `import * as z from 'zod'` to keep default English errors without bundling every Zod locale.",
        },
      ],
    },
  },
  {
    files: ["**/*.ts"],
    plugins: { boundaries },
    extends: [boundaries.configs.strict],
    settings: {
      "import/resolver": {
        typescript: {
          alwaysTryTypes: true,
          project: ["./tsconfig.json", "./projects/webapp/tsconfig.app.json"],
        },
      },
      "boundaries/dependency-nodes": ["import", "dynamic-import"],
      "boundaries/legacy-templates": false,
      "boundaries/root-path": path.resolve(__dirname, ".."),
      "boundaries/elements": [
        {
          type: "shared",
          pattern: "shared/**/*",
          mode: "file",
        },
        {
          type: "main",
          mode: "file",
          pattern: "main.ts",
          basePattern: "frontend/projects/**/src",
          baseCapture: ["app"],
        },
        {
          type: "app",
          mode: "file",
          pattern: "app/app*.ts",
          basePattern: "frontend/projects/**/src",
          baseCapture: ["app"],
        },
        {
          type: "core",
          pattern: "core/**/*",
          mode: "file",
          basePattern: "frontend/projects/**/src/app",
          baseCapture: ["app"],
        },
        {
          type: "ui",
          pattern: "ui/**/*",
          mode: "file",
          basePattern: "frontend/projects/**/src/app",
          baseCapture: ["app"],
        },
        {
          type: "layout",
          pattern: "layout/**/*",
          mode: "file",
          basePattern: "frontend/projects/**/src/app",
          baseCapture: ["app"],
        },
        {
          type: "pattern",
          pattern: "pattern/**/*",
          mode: "file",
          basePattern: "frontend/projects/**/src/app",
          baseCapture: ["app"],
        },
        {
          type: "feature-routes",
          mode: "file",
          pattern: "feature/([^/]+)/*.routes.ts",
          capture: ["feature"],
          basePattern: "frontend/projects/**/src/app",
          baseCapture: ["app"],
        },
        {
          type: "feature",
          pattern: "feature/([^/]+)/**/*",
          mode: "file",
          capture: ["feature"],
          basePattern: "frontend/projects/**/src/app",
          baseCapture: ["app"],
        },
        {
          type: "env",
          pattern: "environments/**/*",
          mode: "file",
          basePattern: "frontend/projects/**/src",
          baseCapture: ["app"],
        },
        {
          type: "test-config",
          mode: "file",
          pattern: "projects/**/test-{setup,providers}.ts",
        },
        {
          type: "e2e-config",
          mode: "file",
          pattern: "playwright.config.ts",
        },
        {
          type: "e2e",
          mode: "file",
          pattern: "e2e/**/*.ts",
        },
        {
          type: "script",
          mode: "file",
          pattern: "scripts/**/*.ts",
        },
        {
          type: "test-spec",
          mode: "file",
          pattern: "**/*.spec.ts",
          basePattern: "frontend/projects/**/src",
          baseCapture: ["app"],
        },
        {
          type: "testing",
          pattern: "testing/**/*",
          mode: "file",
          basePattern: "frontend/projects/**/src",
          baseCapture: ["app"],
        },
      ],
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
  },
  {
    files: ["**/*.ts"],
    rules: {
      "boundaries/element-types": "off",
      "boundaries/entry-point": "off",
      "boundaries/external": "off",
      "boundaries/no-private": "off",
      "boundaries/dependencies": [
        "error",
        {
          default: "disallow",
          rules: [
            {
              from: { type: "main" },
              allow: [
                {
                  to: {
                    type: "app",
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
                {
                  to: {
                    type: "env",
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
              ],
            },
            {
              from: { type: "core" },
              allow: [
                { to: { type: "shared" } },
                {
                  to: {
                    type: ["core", "env"],
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
              ],
            },
            {
              from: { type: "ui" },
              allow: [
                { to: { type: "shared" } },
                {
                  to: {
                    type: ["ui", "env"],
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
              ],
            },
            {
              from: { type: "layout" },
              allow: [
                { to: { type: "shared" } },
                {
                  to: {
                    type: ["core", "ui", "layout", "pattern", "env"],
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
              ],
            },
            {
              from: { type: "app" },
              allow: [
                { to: { type: "shared" } },
                {
                  to: {
                    type: [
                      "app",
                      "core",
                      "ui",
                      "layout",
                      "pattern",
                      "feature-routes",
                      "feature",
                      "env",
                    ],
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
              ],
            },
            {
              from: { type: "pattern" },
              allow: [
                { to: { type: "shared" } },
                {
                  to: {
                    type: ["core", "ui", "env"],
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
              ],
            },
            {
              from: { type: "feature" },
              allow: [
                { to: { type: "shared" } },
                {
                  to: {
                    type: ["core", "ui", "pattern", "env"],
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
                {
                  to: {
                    type: "feature",
                    captured: {
                      app: "{{ from.captured.app }}",
                      feature: "{{ from.captured.feature }}",
                    },
                  },
                },
              ],
            },
            {
              from: { type: "feature-routes" },
              allow: [
                { to: { type: "shared" } },
                {
                  to: {
                    type: ["core", "env"],
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
                {
                  to: {
                    type: ["pattern", "feature"],
                    captured: {
                      app: "{{ from.captured.app }}",
                      feature: "{{ from.captured.feature }}",
                    },
                  },
                },
                {
                  to: {
                    type: "feature-routes",
                    captured: {
                      app: "{{ from.captured.app }}",
                      feature: "!{{ from.captured.feature }}",
                    },
                  },
                },
              ],
            },
            {
              from: { type: "test-config" },
              // `testing` for the stubs the suite needs installed before any
              // spec runs — the pinned browser language, whose only other home
              // would be a copy of itself inside test-setup.ts.
              // `core` for the Logger that the common providers replace.
              allow: [{ to: { type: ["testing", "core"] } }],
            },
            {
              from: { type: "e2e" },
              allow: [{ to: { type: ["e2e", "shared"] } }],
            },
            {
              from: { type: "testing" },
              // `core` for the configuration that `api-testing.ts` replaces.
              allow: [{ to: { type: ["shared", "core"] } }],
            },
            {
              from: { type: "script" },
              allow: [{ to: { type: ["shared", "core"] } }],
            },
            {
              from: { type: "test-spec" },
              allow: [
                { to: { type: ["shared", "testing"] } },
                // e2e *.spec.ts files also classify as `test-spec`; they import
                // their fixtures/helpers (type `e2e`). Permit it here rather than
                // re-typing e2e specs (which destabilises unit-spec matching).
                { to: { type: "e2e" } },
                {
                  to: {
                    type: ["core", "ui", "layout", "pattern", "feature", "env"],
                    captured: { app: "{{ from.captured.app }}" },
                  },
                },
              ],
            },
            {
              disallow: {
                to: { parent: { type: "*" } },
                dependency: {
                  relationship: {
                    to: [null, "!(child|sibling|uncle)"],
                  },
                },
              },
            },
          ],
        },
      ],
      // Disable class suffix rules in accordance with Angular v20 style guide
      "@angular-eslint/component-class-suffix": "off",
      "@angular-eslint/directive-class-suffix": "off",
      "@angular-eslint/pipe-class-suffix": "off",
      // Disable floating promises rule until type-aware linting is properly configured
      "@typescript-eslint/no-floating-promises": "off",
    },
  },
  // Configuration spécifique pour les fichiers de test E2E
  {
    files: ["e2e/**/*.ts"],
    languageOptions: {
      parserOptions: {
        project: "./e2e/tsconfig.json",
      },
    },
    rules: {
      // Renforcer la règle no-floating-promises pour les tests E2E
      "@typescript-eslint/no-floating-promises": "error",
      // Permettre l'usage de any dans les tests pour les mocks
      "@typescript-eslint/no-explicit-any": "warn",
      // Les tests peuvent avoir des fonctions longues
      "max-lines-per-function": "off",
    },
  },
);
