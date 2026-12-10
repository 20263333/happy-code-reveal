import { PIT, type Scene3D } from './monitoring-3d-model';

/** Include the roof caption and the excavation, not just the above-ground floors. */
export function sceneEnvelope(scene: Scene3D) {
  const bottom = -PIT - 0.6;
  const top = Math.max(scene.height + 5, ...scene.labels.map(label => label.y + label.size));
  const radius = Math.hypot(scene.spanX, scene.spanZ) / 2 + 2;
  return { bottom, top, radius, centreY: (bottom + top) / 2 };
}

/** A bounding sphere stays inside both frustum axes throughout automatic rotation. */
export function perspectiveFit(scene: Scene3D, aspect: number, fov: number) {
  const envelope = sceneEnvelope(scene);
  const halfVertical = fov * Math.PI / 360;
  const halfHorizontal = Math.atan(Math.tan(halfVertical) * Math.max(0.01, aspect));
  const radius = Math.hypot(envelope.radius, (envelope.top - envelope.bottom) / 2);
  return { centreY: envelope.centreY, distance: radius / Math.sin(Math.min(halfVertical, halfHorizontal)) * 1.08 };
}

/** Stable yaw-independent bounds prevent the flat view pulsing or clipping while turning. */
export function flatFit(scene: Scene3D, width: number, height: number, pitch: number) {
  const { radius, top, bottom } = sceneEnvelope(scene);
  const tilt = radius * Math.abs(Math.sin(pitch));
  const high = -tilt - top * Math.cos(pitch);
  const low = tilt - bottom * Math.cos(pitch);
  const scale = Math.min(width / (radius * 2), height / (low - high)) * 0.88;
  return { scale, centreY: (high + low) / 2 };
}