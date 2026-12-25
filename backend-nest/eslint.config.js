// @ts-check
const eslint = require('@eslint/js');
const tseslint = require('typescript-eslint');
const prettier = require('eslint-plugin-prettier');
const prettierConfig = require('eslint-config-prettier');

module.exports = tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'supabase/.temp/**',
      '**/*.js',
      '**/*.cjs',
      '**/*.d.ts',
    ],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  prettierConfig,
  {
    files: ['src/**/*.ts'],
    plugins: {
      prettier: prettier,
    },
    rules: {
      // === PRETTIER INTEGRATION ===
      'prettier/prettier': 'error',

      // === TYPESCRIPT BASIC RULES ===
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
        },
      ],
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/prefer-as-const': 'error',

      // === BASIC NAMING CONVENTIONS ===
      '@typescript-eslint/naming-convention': [
        'error',
        {
          selector: 'class',
          format: ['PascalCase'],
        },
        {
          selector: 'interface',
          format: ['PascalCase'],
        },
        {
          selector: 'typeAlias',
          format: ['PascalCase'],
        },
        {
          selector: 'function',
          format: ['camelCase'],
        },
        {
          selector: 'method',
          format: ['camelCase'],
        },
        {
          selector: 'variable',
          format: ['camelCase', 'UPPER_CASE', 'PascalCase'],
          leadingUnderscore: 'allow',
        },
        {
          selector: 'parameter',
          format: ['camelCase'],
          leadingUnderscore: 'allow',
        },
      ],

      // === CODE QUALITY RULES ===
      complexity: ['warn', 15],
      // Counts code only: comments explaining the why, and query builders that
      // prettier splits one call per line, made 50 an alarm nobody acted on.
      'max-lines-per-function': [
        'warn',
        { max: 80, skipBlankLines: true, skipComments: true },
      ],
      'max-params': ['warn', 7],
      'no-console': 'warn',
      'no-debugger': 'error',
      'prefer-const': 'error',
      'no-var': 'error',
      'no-duplicate-imports': 'error',
      'prefer-template': 'error',
      'object-shorthand': 'error',
      'no-unused-private-class-members': 'off',
    },
  },

  // === DOMAIN LAYER: forbid framework/infra dependencies ===
  {
    files: ['src/modules/*/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@nestjs/*'],
              message: 'Domain layer must not import from @nestjs/*',
            },
            {
              group: ['@supabase/*'],
              message: 'Domain layer must not import from @supabase/*',
            },
            {
              group: ['zod', 'zod/*'],
              message:
                'Domain layer must not import zod (use plain TypeScript types)',
            },
          ],
        },
      ],
    },
  },

  // === TEST FILES SPECIFIC RULES ===
  {
    files: ['src/**/*.spec.ts', 'src/**/*.test.ts', 'src/test/**/*.ts'],
    rules: {
      // Tests plus permissifs
      'max-lines-per-function': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      'max-params': 'off',
      'no-console': 'off',
      complexity: 'off',
      '@typescript-eslint/no-floating-promises': 'off',
      '@typescript-eslint/require-await': 'off',
      'no-restricted-imports': 'off',
    },
  },
  {
    files: ['src/**/*.use-case.spec.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "MemberExpression[property.name='createTestingModule']",
          message: 'Build the use case with `new`: see testing-bun.md',
        },
      ],
    },
  },
);
