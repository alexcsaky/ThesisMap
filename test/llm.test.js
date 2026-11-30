// Helpers in the optional Claude layer that must work without a key (no network).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractJson, costUsd, matchQuote } from '../src/llm.js';

test('extractJson prefers a fenced block and survives braces in surrounding prose', () => {
  assert.deepEqual(extractJson('Let me check {the page}.```json\n{"verdict":"supported"}\n```\nDone }'), { verdict: 'supported' });
  assert.deepEqual(extractJson('pre {not json} {"v":2,"s":"}{"} post }'), { v: 2, s: '}{' });
  assert.equal(extractJson('no json here'), null);
  assert.equal(extractJson(''), null);
});

test('matchQuote returns the verbatim original span despite Markdown escapes, spacing and curly quotes', () => {
  const text = 'He is currently on the advisory board of CaML\\. These groups are invite\\-only.\n\nWe built  the “SPT” app.';
  assert.equal(matchQuote(text, 'advisory board of CaML.'), 'advisory board of CaML\\.');
  assert.equal(matchQuote(text, 'invite-only'), 'invite\\-only');
  assert.equal(matchQuote(text, 'We built the "SPT" app.'), 'We built  the “SPT” app.');
  assert.equal(matchQuote(text, 'board of CaML'), 'board of CaML');
  assert.equal(matchQuote(text, 'an invented sentence'), null);
  assert.equal(matchQuote(text, ''), null);
});

test('costUsd uses list prices: $4 / $20 per million tokens, $10 per 1,000 searches', () => {
  assert.equal(costUsd({ input_tokens: 1e6, output_tokens: 1e6, web_searches: 100 }), 25);
  assert.equal(costUsd({ input_tokens: 0, output_tokens: 0, web_searches: 0 }), 0);
});
