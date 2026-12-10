import { MAX_FOOTPRINT_WALLS, type Footprint, type PlanPoint, type PlanWall } from './footprint';

/** Insert a marked corner on the nearest outline edge, preserving polygon order. */
export function insertFootprintPoint(points: Footprint['points'], point: PlanPoint, aspect: number): Footprint['points'] {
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

/** Add one wall between two clicks; tiny or duplicate lines are not walls. */
export function insertFootprintWall(walls: PlanWall[], a: PlanPoint, b: PlanPoint, aspect: number): PlanWall[] {
  if (walls.length >= MAX_FOOTPRINT_WALLS || Math.hypot((b[0] - a[0]) * aspect, b[1] - a[1]) < 0.004 * Math.max(1, aspect)) return walls;
  const duplicate = walls.some(wall => {
    const same = wall.a[0] === a[0] && wall.a[1] === a[1] && wall.b[0] === b[0] && wall.b[1] === b[1];
    const reverse = wall.a[0] === b[0] && wall.a[1] === b[1] && wall.b[0] === a[0] && wall.b[1] === a[1];
    return same || reverse;
  });
  return duplicate ? walls : [...walls, { a, b, exterior: false }];
}
