/** Building outline recognised from an uploaded plan: corner points as fractions of the image (0..1 from the top-left) and the image's width/height. */
export type Footprint = { points: [number, number][]; aspect: number };

const MAX_POINTS = 60;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function area(points: [number, number][], aspect: number): number {
  let sum = 0;
  points.forEach(([x, y], i) => {
    const next = points[(i + 1) % points.length];
    if (next) sum += x * aspect * next[1] - next[0] * aspect * y;
  });
  return Math.abs(sum) / 2;
}

/** Accepts whatever the recogniser or the database returned and keeps only a usable outline: 3 to 60 distinct corners inside the image that enclose a visible area. */
export function cleanFootprint(raw: unknown): Footprint | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as { points?: unknown; aspect?: unknown };
  if (!Array.isArray(source.points)) return null;
  const aspect = clamp(Number(source.aspect) || 1, 0.2, 5);
  const points: [number, number][] = [];
  for (const item of source.points) {
    if (!Array.isArray(item)) continue;
    const x = Number(item[0]);
    const y = Number(item[1]);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const point: [number, number] = [clamp(x, 0, 1), clamp(y, 0, 1)];
    const previous = points.at(-1);
    if (previous && Math.hypot(previous[0] - point[0], previous[1] - point[1]) < 0.004) continue;
    points.push(point);
  }
  const first = points[0];
  const last = points.at(-1);
  if (first && last && points.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.004) points.pop();
  if (points.length < 3 || points.length > MAX_POINTS) return null;
  // Smaller than half a percent of the picture is a stray mark, not a building.
  if (area(points, aspect) < 0.005 * aspect) return null;
  return { points, aspect };
}

/** The outline in metres around its own centre, scaled so its longer side equals longSide; x runs right, z runs towards the viewer. */
export function footprintMetres(footprint: Footprint, longSide: number): { points: [number, number][]; width: number; depth: number } {
  const xs = footprint.points.map(([x]) => x * footprint.aspect);
  const ys = footprint.points.map(([, y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = longSide / Math.max(maxX - minX, maxY - minY, 1e-6);
  return {
    points: footprint.points.map(([x, y]) => [(x * footprint.aspect - (minX + maxX) / 2) * scale, (y - (minY + maxY) / 2) * scale]),
    width: (maxX - minX) * scale,
    depth: (maxY - minY) * scale,
  };
}

export function insidePolygon(points: [number, number][], x: number, z: number): boolean {
  let inside = false;
  points.forEach(([ax, az], i) => {
    const b = points[(i + points.length - 1) % points.length];
    if (!b) return;
    const [bx, bz] = b;
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  });
  return inside;
}
