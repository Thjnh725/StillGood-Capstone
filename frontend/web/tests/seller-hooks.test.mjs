import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { ESLint } = require('eslint');

test('Seller and shared components keep hooks unconditional across loading, empty and ready states', async () => {
  const lint = new ESLint({
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    overrideConfigFile: true,
    overrideConfig: [{
      files: ['**/*.ts', '**/*.tsx'],
      linterOptions: { reportUnusedDisableDirectives: false },
      languageOptions: {
        parser: require('@typescript-eslint/parser'),
        parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
      },
      plugins: { 'react-hooks': require('eslint-plugin-react-hooks') },
      rules: { 'react-hooks/rules-of-hooks': 'error' },
    }],
  });
  const results = await lint.lintFiles(['apps/seller/src', 'packages/shared']);
  const errors = results.flatMap(result => result.messages
    .filter(message => message.severity === 2)
    .map(message => `${result.filePath}:${message.line}: ${message.message}`));
  assert.deepEqual(errors, [], errors.join('\n'));
});
