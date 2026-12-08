import { footprintMetres, insidePolygon, type Footprint } from './footprint';

export type Block3D = { id: string; name: string; floors: number; units: number; progress: number | null; outline?: Footprint | null };
/** One floor plate cut to a recognised outline: which outline, bottom height, thickness and state. */
export type Plate = { shape: number; x: number; z: number; y: number; h: number; kind: 'solid' | 'ghost' | 'work' };
/** Centre and size of one box: x, y, z, width, height, depth. */
export type Box = [number, number, number, number, number, number];
export type Label = { text: string; x: number; y: number; z: number; size: number };
export type Scene3D = {
  solidSlabs: Box[]; solidFrame: Box[]; ghostSlabs: Box[]; ghostFrame: Box[]; formwork: Box[]; pads: Box[];
  labels: Label[]; spanX: number; spanZ: number; height: number;
  /** Outlines in metres around their own centre, and the floor plates that use them. */
  shapes: [number, number][][]; plates: Plate[];
};

const FLOOR = 3;
const SLAB = 0.24;
const BAY = 3.4;
const DEPTH = 12;
const GAP = 9;
const ROWS = [-DEPTH / 2 + 0.4, -1.6, 1.6, DEPTH / 2 - 0.4];

/** How the floors of a block split by its frame progress: poured floors, the one in work, and those still ahead. */
export function floorStates(floors: number, progress: number | null): { built: number; active: number | null } {
  const share = Math.max(0, Math.min(100, progress ?? 0)) / 100;
  const built = Math.min(floors, Math.floor(floors * share + 1e-6));
  return { built, active: share > 0 && built < floors ? built : null };
}

/** Procedural frame of every block: slabs, columns and core walls per real floor, split into built, in-work and future parts. */
export function buildScene(blocks: Block3D[]): Scene3D {
  const scene: Scene3D = { solidSlabs: [], solidFrame: [], ghostSlabs: [], ghostFrame: [], formwork: [], pads: [], labels: [], spanX: 0, spanZ: 0, height: 0, shapes: [], plates: [] };
  const sized = blocks.map(block => {
    const perFloor = block.floors > 0 && block.units > 0 ? Math.ceil(block.units / block.floors) : 6;
    const bays = Math.max(3, Math.min(9, Math.ceil(perFloor / 2) + 1));
    // A recognised outline keeps its real proportions; its longer side takes the size the block would have had.
    const outline = block.outline ? footprintMetres(block.outline, Math.max(bays * BAY, 16)) : null;
    return outline ? { block, bays, width: outline.width, depth: outline.depth, outline: outline.points } : { block, bays, width: bays * BAY, depth: DEPTH, outline: null };
  });
  const cols = sized.length <= 1 ? 1 : sized.length <= 4 ? 2 : Math.ceil(Math.sqrt(sized.length));
  const rows = Math.ceil(sized.length / cols);
  const cellX = Math.max(BAY * 3, ...sized.map(item => item.width)) + GAP;
  const cellZ = Math.max(DEPTH, ...sized.map(item => item.depth)) + GAP + 3;
  scene.spanX = cols * cellX;
  scene.spanZ = rows * cellZ;
  sized.forEach(({ block, bays, width, depth, outline }, index) => {
    const x = ((index % cols) - (cols - 1) / 2) * cellX;
    const z = (Math.floor(index / cols) - (rows - 1) / 2) * cellZ;
    const { built, active } = floorStates(block.floors, block.progress);
    const cores = bays >= 6 ? [-width / 4, width / 4] : [0];
    const wall = FLOOR - SLAB;
    scene.pads.push([x, 0.02, z, width + 7, 0.04, depth + 8]);
    if (outline) {
      const shape = scene.shapes.push(outline) - 1;
      // Columns stand along the outline and on a grid inside it.
      const posts: [number, number][] = [];
      outline.forEach(([ax, az], i) => {
        const next = outline[(i + 1) % outline.length];
        if (!next) return;
        const steps = Math.max(1, Math.round(Math.hypot(next[0] - ax, next[1] - az) / BAY));
        for (let step = 0; step < steps; step++) posts.push([ax + ((next[0] - ax) * step) / steps, az + ((next[1] - az) * step) / steps]);
      });
      for (let gx = -width / 2 + BAY; gx < width / 2; gx += BAY * 1.3) for (let gz = -depth / 2 + BAY; gz < depth / 2; gz += BAY * 1.3) if (insidePolygon(outline, gx, gz)) posts.push([gx, gz]);
      scene.plates.push({ shape, x, z, y: 0.05, h: SLAB, kind: built > 0 || active != null ? 'solid' : 'ghost' });
      for (let floor = 0; floor < block.floors; floor++) {
        const base = floor * FLOOR + SLAB + 0.05;
        const solid = floor < built;
        const working = floor === active;
        scene.plates.push({ shape, x, z, y: base + wall, h: working ? 0.18 : SLAB, kind: working ? 'work' : solid ? 'solid' : 'ghost' });
        const frame = solid || working ? scene.solidFrame : scene.ghostFrame;
        for (const [px, pz] of posts) frame.push([x + px, base + wall / 2, z + pz, 0.45, wall, 0.45]);
        scene.labels.push({ text: String(floor + 1), x: x - width / 2 - 1.3, y: base + wall / 2, z: z + depth / 2 + 1.3, size: 1.25 });
      }
      const top = block.floors * FLOOR + SLAB;
      scene.height = Math.max(scene.height, top);
      scene.labels.push({ text: block.name, x, y: top + 2.6, z, size: 3 });
      return;
    }
    (built > 0 || active != null ? scene.solidSlabs : scene.ghostSlabs).push([x, SLAB / 2 + 0.05, z, width + 1.2, SLAB, DEPTH + 1.2]);
    for (let floor = 0; floor < block.floors; floor++) {
      const base = floor * FLOOR + SLAB + 0.05;
      const mid = base + wall / 2;
      const top = base + wall + SLAB / 2;
      const solid = floor < built;
      const working = floor === active;
      const slabs = solid ? scene.solidSlabs : scene.ghostSlabs;
      const frame = solid || working ? scene.solidFrame : scene.ghostFrame;
      if (working) {
        for (const row of ROWS) scene.formwork.push([x, top, z + row, width, 0.18, 0.18]);
        for (let bay = 0; bay <= bays; bay += 2) scene.formwork.push([x - width / 2 + bay * BAY, top, z, 0.18, 0.18, DEPTH]);
      } else {
        slabs.push([x, top, z, width + 0.6, SLAB, DEPTH + 0.6]);
        for (let bay = 0; bay < bays; bay += 2) for (const side of [-1, 1]) slabs.push([x - width / 2 + (bay + 0.5) * BAY, top, z + side * (DEPTH / 2 + 0.85), BAY * 0.72, SLAB, 1.1]);
      }
      for (let bay = 0; bay <= bays; bay++) for (const row of ROWS) frame.push([x - width / 2 + bay * BAY, mid, z + row, 0.45, wall, 0.45]);
      const core = working ? scene.formwork : frame;
      for (const centre of cores) {
        core.push([x + centre - 1.6, mid, z, 0.26, wall, 3.2], [x + centre + 1.6, mid, z, 0.26, wall, 3.2], [x + centre, mid, z - 1.6, 3.2, wall, 0.26]);
      }
      for (const side of [-1, 1]) frame.push([x + side * (width / 2), mid, z, 0.26, wall, 3.6]);
      scene.labels.push({ text: String(floor + 1), x: x - width / 2 - 1.3, y: mid, z: z + DEPTH / 2 + 1.3, size: 1.25 });
    }
    const roof = block.floors * FLOOR + SLAB;
    scene.height = Math.max(scene.height, roof);
    scene.labels.push({ text: block.name, x, y: roof + 2.6, z, size: 3 });
  });
  return scene;
}

/** Line segments (12 edges per box) so slabs read as crisp floor plates. */
export function edgePositions(boxes: Box[]): number[] {
  const out: number[] = [];
  for (const [x, y, z, w, h, d] of boxes) {
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      out.push(x - w / 2, y + (a * h) / 2, z + (b * d) / 2, x + w / 2, y + (a * h) / 2, z + (b * d) / 2);
      out.push(x + (a * w) / 2, y - h / 2, z + (b * d) / 2, x + (a * w) / 2, y + h / 2, z + (b * d) / 2);
      out.push(x + (a * w) / 2, y + (b * h) / 2, z - d / 2, x + (a * w) / 2, y + (b * h) / 2, z + d / 2);
    }
  }
  return out;
}

/** Top and bottom rings of the plates of one state, as line segments. */
export function plateEdges(scene: Scene3D, kind: Plate['kind']): number[] {
  const out: number[] = [];
  for (const plate of scene.plates) {
    if (plate.kind !== kind) continue;
    const points = scene.shapes[plate.shape] ?? [];
    for (const y of [plate.y, plate.y + plate.h]) points.forEach(([ax, az], i) => {
      const next = points[(i + 1) % points.length];
      if (next) out.push(plate.x + ax, y, plate.z + az, plate.x + next[0], y, plate.z + next[1]);
    });
  }
  return out;
}
