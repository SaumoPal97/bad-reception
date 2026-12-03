import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default [
  { ignores: ['dist/**', 'release/**', 'node_modules/**', 'coverage/**'] },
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
    // Build, icon and zip scripts are Node programs run by npm scripts. They use
    // only Node built-ins, so they get just the Node globals they use.
    files: ['scripts/**/*.mjs'],
    languageOptions: {
      globals: { process: 'readonly', console: 'readonly', URL: 'readonly' },
    },
  },
  {
    // Chrome is reached only through the adapters in src/platform/. The engine and
    // intent blocks below replace this rule with longer lists that still include chrome.
    files: ['src/**/*.ts'],
    ignores: ['src/platform/**'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'chrome', message: 'Use the adapters in src/platform/ to reach Chrome.' },
      ],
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
  {
    // Intent detection is pure: no extension APIs, DOM, timers or clock, and only
    // type imports from the engine. The typescript-eslint rule is used instead of the
    // base rule so one rule covers every import restriction without duplicate reports.
    files: ['src/intent/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'chrome', message: 'Intent detection must not use extension APIs.' }],
          patterns: [
            {
              group: [
                '**/background/**',
                '**/platform/**',
                '**/popup/**',
                '**/content/**',
                '**/demo/**',
              ],
            },
            {
              group: ['**/engine', '**/engine/**'],
              allowTypeImports: true,
              message: 'Intent detection may import only types from the engine.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        'chrome',
        'window',
        'document',
        'location',
        'navigator',
        'localStorage',
        'sessionStorage',
        'setTimeout',
        'setInterval',
        'performance',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Intent detection must not read a clock.' },
        {
          object: 'performance',
          property: 'now',
          message: 'Intent detection must not read a clock.',
        },
      ],
    },
  },
  {
    // The Event_Reducer and Message_Validator are pure: no adapters, content or popup
    // code, and no extension APIs, DOM, timers or clock. The worker wires them to Chrome.
    files: ['src/background/events.ts', 'src/background/messages.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'chrome', message: 'Background logic must not use extension APIs.' }],
          patterns: [
            {
              group: [
                '**/platform',
                '**/platform/**',
                '**/content',
                '**/content/**',
                '**/popup',
                '**/popup/**',
              ],
              message: 'Background logic must not import adapters, content or popup code.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        'chrome',
        'window',
        'document',
        'setTimeout',
        'setInterval',
        'performance',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Background logic must not read a clock.' },
        {
          object: 'performance',
          property: 'now',
          message: 'Background logic must not read a clock.',
        },
      ],
    },
  },
];
