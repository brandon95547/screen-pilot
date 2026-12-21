import js from '@eslint/js';
import globals from 'globals';

const forbid = (files, group, message) => ({
  files,
  rules: { 'no-restricted-imports': ['error', { patterns: [{ group, message }] }] },
});

export default [
  { ignores: ['node_modules/'] },
  js.configs.recommended,
  {
    files: ['extension/**'],
    languageOptions: {
      globals: {
        ...globals.browser,
        chrome: 'readonly',
        documentPictureInPicture: 'readonly',
        webkitSpeechRecognition: 'readonly',
      },
    },
  },
  {
    files: ['server/**', 'tests/**', 'e2e/**', '*.config.js'],
    languageOptions: { globals: globals.node },
  },
  // Code handed to the page or the extension runs there, not in Node.
  { files: ['e2e/**'], languageOptions: { globals: { ...globals.browser, chrome: 'readonly' } } },
  // panel -> agent -> browser, never back up; the extension and the server meet only in the HTTP protocol.
  forbid(
    ['extension/browser/**'],
    ['**/voice/**', '**/agent/**', '**/panel/**', '**/server/**'],
    'browser/ imports only itself.',
  ),
  forbid(
    ['extension/voice/**'],
    ['**/agent/**', '**/browser/**', '**/panel/**', '**/server/**'],
    'voice/ imports only itself.',
  ),
  forbid(
    ['extension/agent/**'],
    ['**/voice/**', '**/panel/**', '**/server/**'],
    'agent/ imports only browser/ and itself.',
  ),
  forbid(
    ['extension/shared/**'],
    ['**/voice/**', '**/agent/**', '**/browser/**', '**/panel/**', '**/server/**'],
    'shared/ imports only itself.',
  ),
  forbid(['extension/panel/**'], ['**/browser/**', '**/server/**'], 'panel/ works through agent/.'),
  forbid(['server/**'], ['**/extension/**'], 'The server never imports extension code.'),
];
