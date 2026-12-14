// Define as verificações de JavaScript, separando o ambiente Node.js do navegador.
module.exports = {
  root: true,
  extends: 'eslint:recommended',
  env: {
    es2022: true,
    node: true,
  },
  parserOptions: {
    ecmaVersion: 2022,
    sourceType: 'module',
  },
  globals: {
    fetch: 'readonly',
    AbortSignal: 'readonly',
  },
  ignorePatterns: ['node_modules/', '.data/', 'coverage/', 'dist/', 'build/'],
  rules: {
    curly: ['error', 'all'],
    eqeqeq: ['error', 'always'],
    'no-var': 'error',
    'prefer-const': 'error',
    'one-var': ['error', 'never'],
    'padding-line-between-statements': [
      'error',
      { blankLine: 'always', prev: 'function', next: '*' },
    ],
    'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
  },
  overrides: [
    {
      files: ['public/**/*.js'],
      env: {
        node: false,
        browser: true,
      },
    },
  ],
};
