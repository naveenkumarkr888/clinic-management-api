import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['node_modules/', 'uploads/'] },
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    rules: {
      eqeqeq: 'error',
      'no-var': 'error',
      'prefer-const': 'error',
      // Express recognises error handlers by their four arguments, so `next` may be unused.
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },
];
