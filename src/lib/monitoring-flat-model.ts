import { rotatePlan, pitQuads, WALL_COLORS, type Box, type Scene3D } from './monitoring-3d-model';

/** One filled polygon of the flat drawing, in model units on the screen plane (y grows downwards). */
export type FlatFace = { points: [number, number][]; color: string; opacity: number; line: string | null; /** The wall this face belongs to, so a click can find it. */ wall?: string };
export type FlatLabel = { text: string; x: number; y: number; size: number };
export type FlatScene = { faces: FlatFace[]; labels: FlatLabel[] };

const shade = (hex: string, k: number) => `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;

/**
 * The same block model drawn without a graphics card: every box and floor plate becomes a few flat polygons,
 * ordered far to near (block by block, floor by floor), so a plain 2D canvas can paint them in order.
 * ahead 'walls' also draws the walls not laid yet, faintly, for marking them; 'frame' makes every poured piece clickable instead.
 * yaw turns the picture around the vertical axis, pitch is how far the viewer looks down; a negative pitch looks up from under the ground.
 */
export function flatScene(scene: Scene3D, yaw: number, pitch: number, ahead: false | 'walls' | 'frame' = false): FlatScene {
  const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const at = (x: number, y: number, z: number): [number, number] => [x * ca - z * sa, (x * sa + z * ca) * sp - y * cp];
  const depth = (x: number, y: number, z: number) => (x * sa + z * ca) * cp + y * sp;
  const under = sp < 0;
  const group = (x: number, z: number) => {
    let best = 0, bestGap = Infinity;
    scene.centres.forEach(([px, pz], i) => { const gap = Math.hypot(x - px, z - pz); if (gap < bestGap) { bestGap = gap; best = i; } });
    return best;
  };
  const items: { group: number; level: number; depth: number; faces: FlatFace[] }[] = [];
  const box = ([x, y, z, w, h, d, angle = 0]: Box, color: string, opacity: number, line: string | null, sides = true, look?: { top: string; level: number }, id?: string) => {
    const x0 = x - w / 2, x1 = x + w / 2, y0 = y - h / 2, y1 = y + h / 2, z0 = z - d / 2, z1 = z + d / 2;
    const corner = (px: number, py: number, pz: number) => { const [rx, rz] = rotatePlan(px - x, pz - z, angle); return at(x + rx, py, z + rz); };
    const faces: FlatFace[] = [];
    if (sides) {
      const fx = Math.sin(yaw + angle) > 0 ? x1 : x0;
      const fz = Math.cos(yaw + angle) > 0 ? z1 : z0;
      faces.push({ points: [corner(fx, y0, z0), corner(fx, y0, z1), corner(fx, y1, z1), corner(fx, y1, z0)], color: shade(color, 0.72), opacity, line });
      faces.push({ points: [corner(x0, y0, fz), corner(x1, y0, fz), corner(x1, y1, fz), corner(x0, y1, fz)], color: shade(color, 0.86), opacity, line });
    }
    // From underneath the lower face of a box is the one that shows.
    const cap = under ? y0 : y1;
    faces.push({ points: [corner(x0, cap, z0), corner(x1, cap, z0), corner(x1, cap, z1), corner(x0, cap, z1)], color: under ? shade(look?.top ?? color, 0.7) : look?.top ?? color, opacity, line });
    if (id) for (const face of faces) face.wall = id;
    items.push({ group: group(x, z), level: look?.level ?? y0, depth: depth(x, y, z), faces });
  };
  // Soil behind a pit is painted before what stands in the pit and soil in front of it after, so the pit reads as a hole.
  for (const item of scene.earth) {
    const centre = scene.centres[group(item[0], item[2])];
    const far = !centre || depth(item[0], 0, item[2]) <= depth(centre[0], 0, centre[1]);
    box(item, '#6f7463', 1, null, true, { top: '#6f7463', level: far && !under ? -100 : -0.5 });
  }
  // The pit has no drawn sides: only the dark slab at its floor, painted from above; from underneath the foundation shows.
  if (!under) for (const pit of scene.pits) {
    const quad = pitQuads(pit)[4];
    if (quad) items.push({ group: group(pit.x, pit.z), level: -pit.depth - 0.2, depth: depth(pit.x, -pit.depth, pit.z), faces: [{ points: quad.map(([x, y, z]) => at(x, y, z)), color: '#5d605a', opacity: 1, line: null }] });
  }
  // A plot marking lies on top of the ground, so it cannot be seen from underneath.
  if (!under) for (const item of scene.pads) box(item, '#d9dfd1', 1, '#aab69f', false, { top: '#d9dfd1', level: -99 });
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
  for (const [walls, color, opacity] of [[scene.walls, WALL_COLORS.built, 1], [scene.wallWork, WALL_COLORS.work, 1], [ahead === 'walls' ? scene.wallAhead : [], WALL_COLORS.ahead, 0.28]] as const) for (const wall of walls) {
    const mx = (wall.ax + wall.bx) / 2, mz = (wall.az + wall.bz) / 2;
    items.push({ group: group(mx, mz), level: wall.y, depth: depth(mx, wall.y, mz), faces: [{ points: [at(wall.ax, wall.y, wall.az), at(wall.bx, wall.y, wall.bz), at(wall.bx, wall.y + wall.h, wall.bz), at(wall.ax, wall.y + wall.h, wall.az)], color, opacity, line: null, ...(wall.id && ahead !== 'frame' ? { wall: wall.id } : {}) }] });
  }
  // Unseen covers over every poured piece, painted after the piece itself, catch the click that marks it.
  if (ahead === 'frame') for (const part of scene.frameParts) box(part.box, '#000000', 0, null, true, undefined, part.id);
  for (const wall of scene.basementWalls) {
    const mx = (wall.ax + wall.bx) / 2, mz = (wall.az + wall.bz) / 2;
    items.push({ group: group(mx, mz), level: wall.y, depth: depth(mx, wall.y + wall.h / 2, mz), faces: [{ points: [at(wall.ax, wall.y, wall.az), at(wall.bx, wall.y, wall.bz), at(wall.bx, wall.y + wall.h, wall.bz), at(wall.ax, wall.y + wall.h, wall.az)], color: wall.kind === 'solid' ? '#c3c8ce' : '#cdb893', opacity: wall.kind === 'solid' ? 1 : 0.18, line: wall.kind === 'solid' ? '#7b838d' : null }] });
  }
  const order = scene.centres.map(([x, z]) => depth(x, 0, z));
  // From above the lowest parts are painted first; from underneath the highest.
  items.sort((a, b) => (order[a.group] ?? 0) - (order[b.group] ?? 0) || (under ? b.level - a.level : a.level - b.level) || a.depth - b.depth);
  return {
    faces: items.flatMap(item => item.faces),
    labels: scene.labels.map(label => { const [x, y] = at(label.x, label.y, label.z); return { text: label.text, x, y, size: label.size }; }),
  };
}
