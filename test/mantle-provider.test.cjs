'use strict';

/**
 * Mantle · Bedrock gateway provider tests (mantle.ts + catalogs).
 * Run with `node --test test/mantle-provider.test.cjs`.
 * Pure-logic only: no network, no keys, no Electron.
 */

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const loadTs = require('./load-ts.cjs');

const mantle = loadTs('src/main/mantle.ts');

test('chat model list is non-empty and gateway-shaped', () => {
  assert.ok(Array.isArray(mantle.MANTLE_CHAT_MODELS));
  assert.ok(mantle.MANTLE_CHAT_MODELS.length >= 5);
  for (const id of mantle.MANTLE_CHAT_MODELS) {
    assert.match(id, /^[a-z0-9.]+\.[a-z0-9._-]+$/i, `gateway model id shape: ${id}`);
  }
  assert.equal(mantle.MANTLE_DEFAULT_BASE_URL, 'https://bedrock-mantle.us-east-1.api.aws/v1');
  assert.equal(mantle.MANTLE_DEFAULT_MODEL, 'mantle/deepseek.v3.2');
});

test('provider block carries explicit apiKey (no env fallback — proven live)', () => {
  const block = mantle.mantleProviderBlock('https://example.invalid/v1', 'KEY123');
  assert.equal(block.npm, '@ai-sdk/openai-compatible');
  assert.equal(block.options.baseURL, 'https://example.invalid/v1');
  assert.equal(block.options.apiKey, 'KEY123');
  assert.deepEqual(Object.keys(block.models).sort(), [...mantle.MANTLE_CHAT_MODELS].sort());
});

test('mantleModelId parses slugs', () => {
  assert.equal(mantle.mantleModelId('mantle/deepseek.v3.2'), 'deepseek.v3.2');
  assert.equal(mantle.mantleModelId('openai/gpt-5'), null);
  assert.equal(mantle.mantleModelId('mantle/'), null);
  assert.equal(mantle.mantleModelId(''), null);
});

test('withMantleEnglish suffixes --prompt without mutating', () => {
  const args = ['--model', 'mantle/deepseek.v3.2', '--prompt', 'You are X'];
  const out = mantle.withMantleEnglish(args);
  assert.notEqual(out, args);
  assert.equal(args[3], 'You are X');
  assert.ok(out[3].startsWith('You are X'));
  assert.ok(out[3].includes('Always respond in English'));
  // idempotent
  assert.equal(mantle.withMantleEnglish(out)[3], out[3]);
  // no flag → untouched (same reference)
  const bare = ['--model', 'x'];
  assert.equal(mantle.withMantleEnglish(bare), bare);
});

test('both catalogs list the mantle slugs under opencode', () => {
  for (const file of ['src/shared/modelCatalog.json', 'docs/model-catalog.json']) {
    const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
    const ids = catalog.providers.opencode.map((m) => m.id);
    for (const mid of mantle.MANTLE_CHAT_MODELS) {
      assert.ok(ids.includes(`mantle/${mid}`), `${file} missing mantle/${mid}`);
    }
  }
});
