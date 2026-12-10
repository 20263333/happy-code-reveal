import type { Footprint } from './footprint';

/** Insert a marked corner on the nearest outline edge, preserving polygon order. */
export function insertFootprintPoint(points: Footprint['points'], point: [number, number], aspect: number): Footprint['points'] {
  if (points.length >= 60) return points;
  if (points.length < 2) return [...points, point];
  let edge = 0;
  let distance = Infinity;
  points.forEach(([x, y], i) => {
    const next = points[(i + 1) % points.length];
    if (!next) return;
    const dx = (next[0] - x) * aspect, dy = next[1] - y;
    const px = (point[0] - x) * aspect, py = point[1] - y;
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (dx * dx + dy * dy || 1)));
    const d = (px - t * dx) ** 2 + (py - t * dy) ** 2;
    if (d < distance) { distance = d; edge = i; }
  });
  return [...points.slice(0, edge + 1), point, ...points.slice(edge + 1)];
}