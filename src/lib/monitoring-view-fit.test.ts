import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { buildScene } from './monitoring-3d-model';
import { flatFit, perspectiveFit, sceneEnvelope } from './monitoring-view-fit';

for (const floors of [1, 16, 32]) for (const [width, height] of [[700, 520], [1700, 460], [340, 380]] as const) {
  const scene = buildScene([{ id: 'a', name: 'Блоки А', floors, units: floors * 8, progress: 0 }]);
  test(`${floors} floors and pit fit a ${width}x${height} perspective view throughout rotation`, () => {
    const fit = perspectiveFit(scene, width / height, 30);
    const envelope = sceneEnvelope(scene);
    const camera = new PerspectiveCamera(30, width / height, 0.05, 6000);
    for (let yaw = 0; yaw < Math.PI * 2; yaw += Math.PI / 8) {
      camera.position.set(Math.sin(yaw) * fit.distance * 0.8, fit.centreY + fit.distance * 0.6, Math.cos(yaw) * fit.distance * 0.8);
      camera.lookAt(0, fit.centreY, 0);
      camera.updateMatrixWorld();
      for (const y of [envelope.bottom, envelope.top]) for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
        const point = new Vector3(Math.cos(angle) * envelope.radius, y, Math.sin(angle) * envelope.radius).project(camera);
        assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, `clipped at ${point.x}, ${point.y}`);
      }
    }
  });
  test(`${floors} floors and pit fit a ${width}x${height} flat view above and below ground`, () => {
    const envelope = sceneEnvelope(scene);
    for (const pitch of [-1.35, -0.52, 0, 0.52, 1.35]) {
      const fit = flatFit(scene, width, height, pitch);
      for (const y of [envelope.bottom, envelope.top]) for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
        const x = Math.cos(angle) * envelope.radius;
        const projectedY = Math.sin(angle) * envelope.radius * Math.sin(pitch) - y * Math.cos(pitch);
        assert.ok(Math.abs(x * fit.scale) < width / 2);
        assert.ok(Math.abs((projectedY - fit.centreY) * fit.scale) < height / 2);
      }
    }
  });
}