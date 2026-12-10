import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertFootprintPoint } from './footprint-editor';

test('a corner marked inside the right edge is inserted there, not at the end', () => {
  assert.deepEqual(insertFootprintPoint([[0, 0], [1, 0], [1, 1], [0, 1]], [0.9, 0.5], 2),
    [[0, 0], [1, 0], [0.9, 0.5], [1, 1], [0, 1]]);
});
test('marking beside the closing edge preserves the polygon order', () => {
  assert.deepEqual(insertFootprintPoint([[0, 0], [1, 0], [1, 1], [0, 1]], [0.1, 0.5], 1),
    [[0, 0], [1, 0], [1, 1], [0, 1], [0.1, 0.5]]);
});