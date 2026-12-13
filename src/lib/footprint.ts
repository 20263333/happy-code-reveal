/** A point or wall on an uploaded plan, stored as fractions of the image from its top-left corner. */
export type PlanPoint = [number, number];
export type PlanWall = { a: PlanPoint; b: PlanPoint; exterior: boolean };
export type MetreWall = { a: PlanPoint; b: PlanPoint; exterior: boolean };
/** Independent offset of one block on the 3D site, in metres from its automatic grid place. */
export type BlockPosition = { x: number; z: number; angle?: number };
/** Building outline and, when recognised, each individual wall on the plan. */
export type Footprint = { points: PlanPoint[]; aspect: number; walls?: PlanWall[]; position?: BlockPosition };
/** A block without an uploaded outline can still have its own saved place on the site. */
export type FootprintDocument = Footprint | { position: BlockPosition };

export const MAX_BLOCK_OFFSET = 500;
const MAX_POINTS = 60;
export const MAX_FOOTPRINT_WALLS = 260;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function area(points: PlanPoint[], aspect: number): number {
  let sum = 0;
  points.forEach(([x, y], i) => {
    const next = points[(i + 1) % points.length];
    if (next) sum += x * aspect * next[1] - next[0] * aspect * y;
  });
  return Math.abs(sum) / 2;
}

function point(raw: unknown): PlanPoint | null {
  if (!Array.isArray(raw)) return null;
  const x = Number(raw[0]), y = Number(raw[1]);
  return Number.isFinite(x) && Number.isFinite(y) ? [clamp(x, 0, 1), clamp(y, 0, 1)] : null;
}

/** Accepts both the AI response and the saved form, removes duplicates and keeps wall order stable for hand-made marks. */
function cleanWalls(raw: unknown, aspect: number): PlanWall[] {
  if (!Array.isArray(raw)) return [];
  const walls: PlanWall[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    let a: PlanPoint | null = null, b: PlanPoint | null = null, exterior = false;
    if (Array.isArray(item)) {
      a = point([item[0], item[1]]); b = point([item[2], item[3]]);
    } else if (item && typeof item === 'object') {
      const wall = item as { a?: unknown; b?: unknown; exterior?: unknown; kind?: unknown };
      a = point(wall.a); b = point(wall.b);
      exterior = wall.exterior === true || wall.kind === 'exterior';
    }
    if (!a || !b) continue;
    const length = Math.hypot((b[0] - a[0]) * aspect, b[1] - a[1]);
    if (length < 0.004 * Math.max(1, aspect)) continue;
    const ends = [a, b].map(p => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).sort();
    const key = `${ends[0]}:${ends[1]}:${exterior}`;
    if (seen.has(key)) continue;
    seen.add(key);
    walls.push({ a, b, exterior });
    if (walls.length >= MAX_FOOTPRINT_WALLS) break;
  }
  return walls;
}

/** Reads a saved block offset from either a full scheme or a placement-only document. */
export function cleanBlockPosition(raw: unknown): BlockPosition | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = (raw as { position?: unknown }).position;
  if (!value || typeof value !== 'object') return null;
  const source = value as { x?: unknown; z?: unknown; angle?: unknown };
  const x = Number(source.x), z = Number(source.z);
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const angle = Number(source.angle);
  return { x: clamp(x, -MAX_BLOCK_OFFSET, MAX_BLOCK_OFFSET), z: clamp(z, -MAX_BLOCK_OFFSET, MAX_BLOCK_OFFSET), ...(Number.isFinite(angle) ? { angle: clamp(angle, -180, 180) } : {}) };
}

/** Keeps a usable outline and any individual wall segments inside the same image coordinate system. */
export function cleanFootprint(raw: unknown): Footprint | null {
  if (!raw || typeof raw !== 'object') return null;
  const source = raw as { points?: unknown; aspect?: unknown; walls?: unknown };
  if (!Array.isArray(source.points)) return null;
  const aspect = clamp(Number(source.aspect) || 1, 0.2, 5);
  const points: PlanPoint[] = [];
  for (const item of source.points) {
    const next = point(item);
    if (!next) continue;
    const previous = points.at(-1);
    if (previous && Math.hypot(previous[0] - next[0], previous[1] - next[1]) < 0.004) continue;
    points.push(next);
  }
  const first = points[0];
  const last = points.at(-1);
  if (first && last && points.length > 1 && Math.hypot(first[0] - last[0], first[1] - last[1]) < 0.004) points.pop();
  if (points.length < 3 || points.length > MAX_POINTS) return null;
  // Smaller than half a percent of the picture is a stray mark, not a building.
  if (area(points, aspect) < 0.005 * aspect) return null;
  const position = cleanBlockPosition(raw);
  return { points, aspect, ...(Array.isArray(source.walls) ? { walls: cleanWalls(source.walls, aspect) } : {}), ...(position ? { position } : {}) };
}

/** Validates what is stored in projects.footprint: a full scheme or only the block's independent site position. */
export function cleanFootprintDocument(raw: unknown): FootprintDocument | null {
  if (raw && typeof raw === 'object' && Array.isArray((raw as { points?: unknown }).points) && ((raw as { points: unknown[] }).points.length)) return cleanFootprint(raw);
  const position = cleanBlockPosition(raw);
  return position ? { position } : null;
}

/** The plan in metres around its own centre, scaled so its longer side equals longSide; x runs right, z towards the viewer. */
export function footprintMetres(footprint: Footprint, longSide: number): { points: PlanPoint[]; walls: MetreWall[]; width: number; depth: number } {
  const xs = footprint.points.map(([x]) => x * footprint.aspect);
  const ys = footprint.points.map(([, y]) => y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const scale = longSide / Math.max(maxX - minX, maxY - minY, 1e-6);
  const at = ([x, y]: PlanPoint): PlanPoint => [(x * footprint.aspect - (minX + maxX) / 2) * scale, (y - (minY + maxY) / 2) * scale];
  return {
    points: footprint.points.map(at),
    walls: (footprint.walls ?? []).map(wall => ({ a: at(wall.a), b: at(wall.b), exterior: wall.exterior })),
    width: (maxX - minX) * scale,
    depth: (maxY - minY) * scale,
  };
}

export function insidePolygon(points: PlanPoint[], x: number, z: number): boolean {
  let inside = false;
  points.forEach(([ax, az], i) => {
    const b = points[(i + points.length - 1) % points.length];
    if (!b) return;
    const [bx, bz] = b;
    if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
  });
  return inside;
}
