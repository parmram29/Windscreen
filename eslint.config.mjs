// Lint rules for the TypeScript packages (domain and api). The web app keeps Next's own config.
import js from '@eslint/js';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['**/node_modules/**', '**/coverage/**', '**/dist/**', 'apps/web/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  ...tseslint.configs.stylisticTypeChecked,
  security.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['*.mjs', '*.ts'] },
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Every promise is awaited or explicitly handled.
      '@typescript-eslint/no-floating-promises': 'error',
      '@typescript-eslint/explicit-function-return-type': [
        'error',
        { allowExpressions: true, allowTypedFunctionExpressions: true },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
      eqeqeq: ['error', 'always'],
      'no-console': 'error',
      'no-eval': 'error',
      'no-implied-eval': 'error',
      'no-new-func': 'error',
      // Fastify plugins and handlers are async by convention, so a sync body never has to call
      // `done` or `reply.send` by hand. The floating-promise rules still catch real mistakes.
      '@typescript-eslint/require-await': 'off',
      // We narrow with `as T` after an explicit check and ban `!`, so this style rule conflicts.
      '@typescript-eslint/non-nullable-type-assertion-style': 'off',
      // Index access is guarded by noUncheckedIndexedAccess in tsconfig; this rule only adds noise.
      'security/detect-object-injection': 'off',
    },
  },
  {
    files: ['**/test/**', '**/*.test.ts', '**/scripts/**', 'apps/api/dev/**'],
    rules: {
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-non-null-assertion': 'off',
      'security/detect-non-literal-fs-filename': 'off',
      'no-console': 'off',
    },
  },
  {
    // Command-line entry points report to the terminal.
    files: ['apps/api/src/infra/db/migrate.ts', 'apps/api/src/jobs/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.mjs', '**/vitest.config.ts'],
    extends: [tseslint.configs.disableTypeChecked],
  },
);
