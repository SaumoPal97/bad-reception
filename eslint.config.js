import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['dist/**', 'node_modules/**', 'coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
    },
  },
  {
    // Hook scripts are Node programs that run outside the extension, so they get
    // the Node globals they use. They are still linted with the recommended rules.
    files: ['.kiro/hooks/scripts/**/*.mjs'],
    languageOptions: {
      globals: { process: 'readonly' },
    },
  },
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'chrome', message: 'The engine must not use extension APIs.' }],
          patterns: [
            { group: ['**/background/**', '**/platform/**', '**/popup/**'] },
            {
              // Everything under content/ is forbidden except the pure stages module.
              // A regex is used because a negated glob cannot re-include a file
              // inside a directory that an earlier glob already excluded.
              regex: '(^|/)content/(?!shared/stages$)',
              message: 'The engine may import only content/shared/stages.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        'chrome',
        'window',
        'document',
        'localStorage',
        'setTimeout',
        'setInterval',
        'performance',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'The engine must not read a clock.' },
      ],
    },
  },
];
