// CSV cells are safe to open in a spreadsheet (exports of the decision log and the blind set).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { csvCell } from '../src/csv.js';

test('csvCell neutralises formulas in text and quotes when needed', () => {
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`);
  assert.equal(csvCell('+1 555'), "'+1 555");
  assert.equal(csvCell('@SUM(A1)'), "'@SUM(A1)");
  assert.equal(csvCell('-2'), "'-2");
  assert.equal(csvCell(-2), '-2');
  assert.equal(csvCell(40000), '40000');
  assert.equal(csvCell('plain text'), 'plain text');
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('line\rbreak'), '"line\rbreak"');
  assert.equal(csvCell(null), '');
  assert.equal(csvCell('x', { alwaysQuote: true }), '"x"');
});
