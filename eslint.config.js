const nextVitals = require('eslint-config-next/core-web-vitals');
const nextTs = require('eslint-config-next/typescript');

module.exports = [
  {
    ignores: ['.next/**', 'node_modules/**', 'out/**', 'coverage/**', 'whatsapp_sessions/**'],
  },
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      'prefer-const': 'warn',
    },
  },
  {
    files: ['*.config.js', 'jest.setup.js', 'server.js'],
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
];
