// ESLint flat config (ESLint v9+). Uses .mjs so it parses as ESM while the
// application itself stays CommonJS.
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    // Build output and generated Prisma client are not lint targets.
    ignores: ['dist/**', 'generated/**', 'node_modules/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      // This backend logs intentionally throughout services/middlewares.
      'no-console': 'off',
      // Prisma types are occasionally cast through `any` in the existing code.
      '@typescript-eslint/no-explicit-any': 'off',
      // Users place a leading underscore on intentionally unused parameters.
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_' },
      ],
    },
  },
);
