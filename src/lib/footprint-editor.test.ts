import { test } from 'node:test';
import assert from 'node:assert/strict';
import { insertFootprintPoint, insertFootprintWall } from './footprint-editor';

test('a corner marked inside the right edge is inserted there, not at the end', () => {
  assert.deepEqual(insertFootprintPoint([[0, 0], [1, 0], [1, 1], [0, 1]], [0.9, 0.5], 2),
    [[0, 0], [1, 0], [0.9, 0.5], [1, 1], [0, 1]]);
});
test('marking beside the closing edge preserves the polygon order', () => {
  assert.deepEqual(insertFootprintPoint([[0, 0], [1, 0], [1, 1], [0, 1]], [0.1, 0.5], 1),
    [[0, 0], [1, 0], [1, 1], [0, 1], [0.1, 0.5]]);
});
test('two clicks add one separate interior wall and reversed duplicates are rejected', () => {
  const wall = { a: [0.2, 0.2] as [number, number], b: [0.8, 0.2] as [number, number], exterior: false };
  assert.deepEqual(insertFootprintWall([], wall.a, wall.b, 1), [wall]);
  assert.deepEqual(insertFootprintWall([wall], wall.b, wall.a, 1), [wall]);
  assert.deepEqual(insertFootprintWall([wall], [0.4, 0.4], [0.4, 0.4], 1), [wall]);
});