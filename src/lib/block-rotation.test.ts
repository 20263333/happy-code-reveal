import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanBlockPosition } from './footprint';
import { buildScene, buildingGap, edgePositions, pitQuads, type Block3D } from './monitoring-3d-model';
import { flatScene } from './monitoring-flat-model';
const block: Block3D = { id: 'a', name: 'A', floors: 2, units: 8, progress: 50, walls: 50 };
test('saved rotation is bounded and older placements remain unchanged', () => {
  assert.deepEqual(cleanBlockPosition({ position: { x: 0, z: 2 } }), { x: 0, z: 2 });
  assert.deepEqual(cleanBlockPosition({ position: { x: 0, z: 2, angle: 90 } }), { x: 0, z: 2, angle: 90 });
  assert.equal(cleanBlockPosition({ position: { x: 0, z: 0, angle: 999 } })?.angle, 180);
});
test('90 degree rotation turns frame, ground, walls, pit and labels together without changing mark identities', () => {
  const base = buildScene([block]), turned = buildScene([{ ...block, position: { x: 0, z: 0, angle: 90 } }]);
  assert.deepEqual(turned.frameParts.map(p => p.id), base.frameParts.map(p => p.id));
  assert.equal(turned.frameDone, base.frameDone);
  const a = base.frameParts[1]!.box, b = turned.frameParts[1]!.box;
  assert.ok(Math.abs(b[0] - a[2]) < 1e-8 && Math.abs(b[2] + a[0]) < 1e-8);
  assert.equal(b[6], Math.PI / 2);
  assert.equal(turned.earth[0]?.[6], Math.PI / 2);
  assert.equal(turned.pits[0]?.angle, Math.PI / 2);
  const originalPit = pitQuads(base.pits[0]!)[0]![0]!, turnedPit = pitQuads(turned.pits[0]!)[0]![0]!;
  assert.ok(Math.abs(originalPit[2] - turnedPit[0]) < 1e-8);
  assert.ok(Math.abs(base.walls[0]!.az - turned.walls[0]!.ax) < 1e-8);
  assert.ok(Math.abs(base.labels[0]!.z - turned.labels[0]!.x) < 1e-8);
  assert.ok(edgePositions(turned.solidSlabs).every(Number.isFinite));
  assert.notDeepEqual(flatScene(base, 0.2, 0.5).faces, flatScene(turned, 0.2, 0.5).faces);
});
test('rotated building distance uses oriented edges rather than unrotated bounds', () => {
  const a = { id: 'a', name: 'A', x: 0, z: 0, width: 10, depth: 6 };
  const b = { ...a, id: 'b', x: 10, angle: 90 };
  assert.equal(buildingGap(a, b), 2);
  assert.equal(buildingGap(a, { ...b, x: 8 }), 0);
  assert.equal(buildingGap(a, { ...b, x: 7.5 }), -0.5);
  assert.equal(buildingGap(a, { ...b, x: 8.5 }), 0.5);
  assert.equal(buildingGap(a, { ...b, x: 13, z: 9 }), 5.1);
});
