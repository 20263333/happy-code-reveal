import type { Box, Scene3D } from './monitoring-3d-model';

/** One filled polygon of the flat drawing, in model units on the screen plane (y grows downwards). */
export type FlatFace = { points: [number, number][]; color: string; opacity: number; line: string | null };
export type FlatLabel = { text: string; x: number; y: number; size: number };
export type FlatScene = { faces: FlatFace[]; labels: FlatLabel[] };

const shade = (hex: string, k: number) => `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;

/**
 * The same block model drawn without a graphics card: every box and floor plate becomes a few flat polygons,
 * ordered far to near (block by block, floor by floor), so a plain 2D canvas can paint them in order.
 * yaw turns the picture around the vertical axis, pitch is how far the viewer looks down.
 */
export function flatScene(scene: Scene3D, yaw: number, pitch: number): FlatScene {
  const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const at = (x: number, y: number, z: number): [number, number] => [x * ca - z * sa, (x * sa + z * ca) * sp - y * cp];
  const depth = (x: number, y: number, z: number) => (x * sa + z * ca) * cp + y * sp;
  const group = (x: number, z: number) => {
    let best = 0, bestGap = Infinity;
    scene.pads.forEach(([px, , pz], i) => { const gap = Math.hypot(x - px, z - pz); if (gap < bestGap) { bestGap = gap; best = i; } });
    return best;
  };
  const items: { group: number; level: number; depth: number; faces: FlatFace[] }[] = [];
  const box = ([x, y, z, w, h, d]: Box, color: string, opacity: number, line: string | null, sides = true) => {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, z0 = z - d / 2, z1 = z + d / 2;
    const faces: FlatFace[] = [];
    if (sides) {
      const fx = sa > 0 ? x1 : x0;
      const fz = ca > 0 ? z1 : z0;
      faces.push({ points: [at(fx, y0, z0), at(fx, y0, z1), at(fx, y1, z1), at(fx, y1, z0)], color: shade(color, 0.72), opacity, line });
      faces.push({ points: [at(x0, y0, fz), at(x1, y0, fz), at(x1, y1, fz), at(x0, y1, fz)], color: shade(color, 0.86), opacity, line });
    }
    faces.push({ points: [at(x0, y1, z0), at(x1, y1, z0), at(x1, y1, z1), at(x0, y1, z1)], color, opacity, line });
    items.push({ group: group(x, z), level: y0, depth: depth(x, y, z), faces });
  };
  for (const item of scene.solidSlabs) box(item, '#d3d8de', 1, '#7b838d');
  for (const item of scene.solidFrame) box(item, '#9ca4ae', 1, null);
  for (const item of scene.formwork) box(item, '#e39a2d', 1, null);
  for (const item of scene.ghostFrame) box(item, '#cdb893', 0.2, null);
  for (const item of scene.ghostSlabs) box(item, '#efe0c4', 0.3, '#b3a384');
  const plateLook = { solid: ['#d3d8de', 1, '#7b838d'], work: ['#e39a2d', 1, '#b97413'], ghost: ['#efe0c4', 0.3, '#b3a384'] } as const;
  for (const plate of scene.plates) {
    const points = scene.shapes[plate.shape];
    if (!points?.length) continue;
    const [color, opacity, line] = plateLook[plate.kind];
    const ring = (y: number) => points.map(([px, pz]) => at(plate.x + px, y, plate.z + pz));
    items.push({
      group: group(plate.x, plate.z), level: plate.y, depth: depth(plate.x, plate.y, plate.z),
      faces: [{ points: ring(plate.y), color: shade(color, 0.78), opacity, line: null }, { points: ring(plate.y + plate.h), color, opacity, line }],
    });
  }
  const order = scene.pads.map(([x, y, z]) => depth(x, y, z));
  items.sort((a, b) => (order[a.group] ?? 0) - (order[b.group] ?? 0) || a.level - b.level || a.depth - b.depth);
  const ground: FlatFace[] = [];
  const hx = scene.spanX / 2 + 3, hz = scene.spanZ / 2 + 3;
  ground.push({ points: [at(-hx, -0.02, -hz), at(hx, -0.02, -hz), at(hx, -0.02, hz), at(-hx, -0.02, hz)], color: '#a8bda4', opacity: 1, line: null });
  for (const [x, y, z, w, , d] of scene.pads) ground.push({ points: [at(x - w / 2, y, z - d / 2), at(x + w / 2, y, z - d / 2), at(x + w / 2, y, z + d / 2), at(x - w / 2, y, z + d / 2)], color: '#b9cbb4', opacity: 1, line: '#8fa58b' });
  return {
    faces: [...ground, ...items.flatMap(item => item.faces)],
    labels: scene.labels.map(label => { const [x, y] = at(label.x, label.y, label.z); return { text: label.text, x, y, size: label.size }; }),
  };
}
