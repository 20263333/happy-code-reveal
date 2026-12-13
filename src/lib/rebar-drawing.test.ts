import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawingBars } from './rebar-drawing';
import { rebarTonnes } from './construction-detail';
test('PDF explicit bar sizes convert millimetres to metres and yield the same weight', () => {
  const rows = drawingBars('Ø12 L=6000 мм n=100\nØ16 × 6 м × 20 шт');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0], { diameter: 12, length: 6, count: 100, source: 'Ø12 L=6000 мм n=100' });
  assert.equal(rebarTonnes(rows.slice(0, 1)), 0.533);
});
test('ambiguous bare table numbers, omitted values, and impossible sizes produce no invented bars', () => {
  for (const text of ['12 6000 100', 'Ø12 × 6 × 100', 'Ø12 L=6000 мм', 'Ø12 L=0 мм n=100', 'Ø100 × 6 м × 100']) assert.deepEqual(drawingBars(text), []);
});
test('decimal comma and repeated rows keep source evidence without silently deduplicating quantities', () => {
  const rows = drawingBars('Ø12 × 6,5 м × 100 шт\nØ12 × 6,5 м × 100 шт');
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.length, 6.5);
});
