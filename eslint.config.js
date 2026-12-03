import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default [
  {
    ignores: [
      'dist/**',
      'dist-demo/**',
      'release/**',
      'node_modules/**',
      'coverage/**',
      '.fixture/**',
    ],
  },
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
  {
    // The TV and phone renderers only draw what the pure modules return. They reach no
    // adapters, intent detection or Selector_Module, so the try-it page can drive them.
    // The two content-script entries wire in chromePlatform, so they are left out.
    files: ['src/content/tv/**/*.ts', 'src/content/phone/**/*.ts'],
    ignores: ['src/content/tv/index.ts', 'src/content/phone/index.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                '**/platform',
                '**/platform/**',
                '**/intent',
                '**/intent/**',
                '**/shared/selectors',
              ],
              message: 'Renderers must not import adapters, intent or selectors.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'chrome', message: 'Renderers must not use extension APIs.' },
      ],
    },
  },
  {
    // The pure effects modules decide the look as plain functions of their inputs, so they
    // run in plain tests: no extension APIs, DOM, timers, clock or random source. Flat config
    // takes each rule from the last matching block, so this block repeats the renderer
    // block's import and chrome restrictions for the tv/ and phone/ files it covers.
    files: [
      'src/content/shared/curve.ts',
      'src/content/shared/reading.ts',
      'src/content/shared/displayed.ts',
      'src/content/shared/antenna-controller.ts',
      'src/content/shared/effects-model.ts',
      'src/content/shared/schedule.ts',
      'src/content/shared/flash-guard.ts',
      'src/content/shared/noise.ts',
      'src/content/shared/colour.ts',
      'src/content/shared/palette.ts',
      'src/content/shared/bitmap-font.ts',
      'src/content/shared/messages.ts',
      'src/content/shared/hiss-gain.ts',
      'src/content/shared/layout.ts',
      'src/content/shared/calm.ts',
      'src/content/shared/frame-layout.ts',
      'src/content/shared/column-settle.ts',
      'src/content/shared/off-air.ts',
      'src/content/tv/look.ts',
      'src/content/tv/roll.ts',
      'src/content/tv/sign-off.ts',
      'src/content/tv/test-card.ts',
      'src/content/phone/look.ts',
      'src/content/phone/reveal.ts',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/platform', '**/platform/**'],
              message: 'The effects logic must not import adapters.',
            },
            {
              group: ['**/intent', '**/intent/**'],
              allowTypeImports: true,
              message: 'The effects logic may import only types from intent detection.',
            },
            {
              group: [
                '**/shared/mount',
                '**/shared/device',
                '**/shared/selectors',
                '**/shared/dom',
                '**/shared/noise-layer',
                '**/shared/reading-source',
                '**/shared/report',
                '**/shared/page',
                '**/shared/start',
                '**/tv/renderer',
                '**/tv/picture',
                '**/tv/antenna-control',
                '**/tv/hiss',
                '**/phone/renderer',
                '**/phone/filters',
                '**/phone/indicator',
                '**/phone/panels',
              ],
              message: 'The effects logic must not import DOM-using content modules.',
            },
            {
              // Sibling imports such as './mount' or './renderer' do not match the globs above.
              regex: '^\\./(mount|device|selectors|dom|noise-layer|reading-source|report|page|start)$',
              message: 'The effects logic must not import DOM-using content modules.',
            },
            {
              regex: '^\\./(renderer|picture|antenna-control|hiss|filters|indicator|panels)$',
              message: 'The effects logic must not import DOM-using content modules.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        'chrome',
        'window',
        'document',
        'requestAnimationFrame',
        'setTimeout',
        'setInterval',
        'performance',
        'crypto',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Effects logic must not read a clock.' },
        {
          object: 'performance',
          property: 'now',
          message: 'Effects logic must not read a clock.',
        },
        {
          object: 'Math',
          property: 'random',
          message: 'Effects logic must not use a random source.',
        },
      ],
    },
  },
  {
    // The popup builds its page with createElement and textContent only, and runs no
    // string as code. This block replaces the src/** no-restricted-globals rule for these
    // files, so it repeats chrome.
    files: ['src/popup/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        { name: 'chrome', message: 'Use the adapters in src/platform/ to reach Chrome.' },
        { name: 'eval', message: 'The popup must not run strings as code.' },
      ],
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Build popup DOM with createElement and textContent.' },
        { property: 'outerHTML', message: 'Build popup DOM with createElement and textContent.' },
        {
          property: 'insertAdjacentHTML',
          message: 'Build popup DOM with createElement and textContent.',
        },
        {
          object: 'document',
          property: 'write',
          message: 'Build popup DOM with createElement and textContent.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          // Assignments are also reported by no-restricted-properties; this names them
          // explicitly, as the popup spec asks, for both el.innerHTML and el['innerHTML'].
          selector:
            "AssignmentExpression[left.type='MemberExpression'][left.computed=false][left.property.name=/^(innerHTML|outerHTML)$/]",
          message: 'Build popup DOM with createElement and textContent.',
        },
        {
          selector:
            "AssignmentExpression[left.type='MemberExpression'][left.computed=true][left.property.value=/^(innerHTML|outerHTML)$/]",
          message: 'Build popup DOM with createElement and textContent.',
        },
        {
          selector: "NewExpression[callee.name='Function']",
          message: 'The popup must not run strings as code.',
        },
        {
          selector: "CallExpression[callee.name='Function']",
          message: 'The popup must not run strings as code.',
        },
      ],
    },
  },
  {
    // The View_Builder, text helpers, Announcer and Popup_Palette are pure, so they run in
    // plain tests: no adapters, DOM-using popup modules, extension APIs, DOM, timers, clock
    // or random source. Flat config takes each rule from the last matching block, so this
    // block repeats the popup block's chrome, eval and HTML-member restrictions. The popup
    // block's no-restricted-syntax rule is not set here, so it still applies.
    files: [
      'src/popup/view-model.ts',
      'src/popup/text.ts',
      'src/popup/announcer.ts',
      'src/popup/palette.ts',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['**/platform', '**/platform/**'],
              message: 'The pure popup modules must not import adapters.',
            },
            {
              group: ['**/popup/controller', '**/popup/page', '**/popup/meter', '**/popup/main'],
              message: 'The pure popup modules must not import DOM-using popup modules.',
            },
            {
              // Sibling imports such as './page' do not match the globs above.
              regex: '^\\./(controller|page|meter|main)$',
              message: 'The pure popup modules must not import DOM-using popup modules.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        'chrome',
        'window',
        'document',
        'requestAnimationFrame',
        'setTimeout',
        'setInterval',
        'performance',
        'eval',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Pure popup logic must not read a clock.' },
        {
          object: 'performance',
          property: 'now',
          message: 'Pure popup logic must not read a clock.',
        },
        {
          object: 'Math',
          property: 'random',
          message: 'Pure popup logic must not use a random source.',
        },
        { property: 'innerHTML', message: 'Build popup DOM with createElement and textContent.' },
        { property: 'outerHTML', message: 'Build popup DOM with createElement and textContent.' },
        {
          property: 'insertAdjacentHTML',
          message: 'Build popup DOM with createElement and textContent.',
        },
        {
          object: 'document',
          property: 'write',
          message: 'Build popup DOM with createElement and textContent.',
        },
      ],
    },
  },
  {
    // The try-it page runs without the extension: no adapters, background, intent, popup or
    // Selector_Module, and no extension APIs. It builds its DOM with createElement and
    // textContent and runs no string as code. This block replaces the src/** rule for
    // no-restricted-globals in these files, so it repeats chrome.
    files: ['src/demo/**/*.ts'],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'chrome', message: 'The try-it page must not use extension APIs.' }],
          patterns: [
            {
              group: [
                '**/platform',
                '**/platform/**',
                '**/background',
                '**/background/**',
                '**/intent',
                '**/intent/**',
                '**/popup',
                '**/popup/**',
                '**/shared/selectors',
              ],
              message:
                'The try-it page must not import adapters, background, intent, popup or selectors.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'chrome', message: 'The try-it page must not use extension APIs.' },
        { name: 'eval', message: 'The try-it page must not run strings as code.' },
      ],
      'no-restricted-properties': [
        'error',
        { property: 'innerHTML', message: 'Build page DOM with createElement and textContent.' },
        { property: 'outerHTML', message: 'Build page DOM with createElement and textContent.' },
        {
          property: 'insertAdjacentHTML',
          message: 'Build page DOM with createElement and textContent.',
        },
        {
          object: 'document',
          property: 'write',
          message: 'Build page DOM with createElement and textContent.',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          // Assignments are also reported by no-restricted-properties; this names them
          // explicitly, as for the popup, for both el.innerHTML and el['innerHTML'].
          selector:
            "AssignmentExpression[left.type='MemberExpression'][left.computed=false][left.property.name=/^(innerHTML|outerHTML)$/]",
          message: 'Build page DOM with createElement and textContent.',
        },
        {
          selector:
            "AssignmentExpression[left.type='MemberExpression'][left.computed=true][left.property.value=/^(innerHTML|outerHTML)$/]",
          message: 'Build page DOM with createElement and textContent.',
        },
        {
          selector: "NewExpression[callee.name='Function']",
          message: 'The try-it page must not run strings as code.',
        },
        {
          selector: "CallExpression[callee.name='Function']",
          message: 'The try-it page must not run strings as code.',
        },
      ],
    },
  },
  {
    // The Pure_Demo_Modules decide what the page shows as plain functions of their inputs,
    // so they run in plain Node tests: no DOM-using content or demo modules, extension APIs,
    // DOM, timers, clock or random source. Flat config takes each rule from the last
    // matching block, so this block repeats the src/demo block's import, chrome, eval and
    // HTML-member restrictions. The src/demo block's no-restricted-syntax rule is not set
    // here, so it still applies.
    files: [
      'src/demo/options.ts',
      'src/demo/playback.ts',
      'src/demo/page-model.ts',
      'src/demo/announcer.ts',
      'src/demo/device-frame.ts',
      'src/demo/rules.ts',
      'src/demo/scene.ts',
      'src/demo/draw-gate.ts',
      'src/demo/shapes.ts',
      'src/demo/feed-data.ts',
      'src/demo/avatar.ts',
      'src/demo/photo.ts',
      'src/demo/palette.ts',
      'src/demo/links.ts',
    ],
    rules: {
      '@typescript-eslint/no-restricted-imports': [
        'error',
        {
          paths: [{ name: 'chrome', message: 'The try-it page must not use extension APIs.' }],
          patterns: [
            {
              group: [
                '**/platform',
                '**/platform/**',
                '**/background',
                '**/background/**',
                '**/intent',
                '**/intent/**',
                '**/popup',
                '**/popup/**',
                '**/shared/selectors',
              ],
              message:
                'The try-it page must not import adapters, background, intent, popup or selectors.',
            },
            {
              group: [
                '**/shared/dom',
                '**/shared/mount',
                '**/shared/noise-layer',
                '**/shared/reading-source',
                '**/shared/report',
                '**/shared/page',
                '**/shared/start',
                '**/content/tv',
                '**/content/tv/**',
                '**/content/phone',
                '**/content/phone/**',
              ],
              message: 'The pure demo modules must not import DOM-using content modules.',
            },
            {
              group: [
                '**/demo/painter',
                '**/demo/broadcast',
                '**/demo/feed',
                '**/demo/page',
                '**/demo/devices',
                '**/demo/page-controller',
                '**/demo/main',
              ],
              message: 'The pure demo modules must not import DOM-using demo modules.',
            },
            {
              // Sibling imports such as './page' do not match the globs above.
              regex: '^\\./(painter|broadcast|feed|page|devices|page-controller|main)$',
              message: 'The pure demo modules must not import DOM-using demo modules.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        'chrome',
        'eval',
        'window',
        'document',
        'location',
        'navigator',
        'matchMedia',
        'crypto',
        'requestAnimationFrame',
        'setTimeout',
        'setInterval',
        'performance',
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Pure demo logic must not read a clock.' },
        {
          object: 'performance',
          property: 'now',
          message: 'Pure demo logic must not read a clock.',
        },
        {
          object: 'Math',
          property: 'random',
          message: 'Pure demo logic must not use a random source.',
        },
        { property: 'innerHTML', message: 'Build page DOM with createElement and textContent.' },
        { property: 'outerHTML', message: 'Build page DOM with createElement and textContent.' },
        {
          property: 'insertAdjacentHTML',
          message: 'Build page DOM with createElement and textContent.',
        },
        {
          object: 'document',
          property: 'write',
          message: 'Build page DOM with createElement and textContent.',
        },
      ],
    },
  },
];
