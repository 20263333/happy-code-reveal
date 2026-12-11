import { footprintMetres, insidePolygon, type BlockPosition, type Footprint } from './footprint';
import { frameByHand, isFrameKey, wallsByHand, type MarkRequest, type WallMarks } from './wall-marks';

export const WALL_COLORS = { built: '#aeb4b8', work: '#eab308', ahead: '#6b7280' } as const;

export type Block3D = { id: string; name: string; floors: number; units: number; progress: number | null; outline?: Footprint | null;
  /** Independent offset on the site in metres; absent keeps the automatic grid place. */
  position?: BlockPosition | null;
  /** Recorded progress of the pit/foundation stage and of the masonry stage; absent when the block has no such stage. */
  pit?: number | null; walls?: number | null;
  /** Walls and frame pieces marked as built by hand; wall marks replace the masonry percent and frame marks the frame percent of this block. */
  marks?: WallMarks | null;
};
/** One straight piece of outer wall between two columns: both ends on the ground plan, bottom height and height. */
export type Wall = { ax: number; az: number; bx: number; bz: number; y: number; h: number; /** "block|floor:wall" of the wall this piece belongs to. */ id?: string };
/** One floor plate cut to a recognised outline: which outline, bottom height, thickness and state. */
export type Plate = { shape: number; x: number; z: number; y: number; h: number; kind: 'solid' | 'ghost' | 'work' };
/** Centre and size of one box: x, y, z, width, height, depth. */
export type Box = [number, number, number, number, number, number];
export type Point3D = [number, number, number];
/** One separately poured piece of a floor (a column, a core wall or the floor plate), for marking it by hand. */
export type FramePart = { box: Box; id: string; done: boolean };
/** An excavation under a block: an earthen pit with sloping sides below the opening cut in the ground plate, wider than the building so it shows around it. */
export type Pit = { blockId: string; frame: number; x: number; z: number; topW: number; topD: number; bottomW: number; bottomD: number; depth: number };
export type Label = { text: string; x: number; y: number; z: number; size: number };
export type Scene3D = {
  solidSlabs: Box[]; solidFrame: Box[]; ghostSlabs: Box[]; ghostFrame: Box[]; formwork: Box[]; pads: Box[];
  labels: Label[]; spanX: number; spanZ: number; height: number;
  /** Outlines in metres around their own centre, and the floor plates that use them. */
  shapes: [number, number][][]; plates: Plate[];
  /** Pieces of the thin ground plate (open above every pit, nothing under it so the site reads from below too), plot borders, excavations and their flat bottoms. */
  earth: Box[]; plots: Box[]; pits: Pit[]; pitBottoms: Box[]; centres: [number, number][];
  /** Outer walls already laid and the piece being laid now. */
  walls: Wall[]; wallWork: Wall[];
  /** Walls not laid yet, one piece each; shown only while walls are being marked. */
  wallAhead: Wall[];
  /** Basement retaining walls follow the same outline as the floors; future walls remain translucent. */
  basementWalls: (Wall & { kind: 'solid' | 'ghost' })[];
  /** Separate walls laid so far and walls in all, counted only for blocks that have a masonry stage. */
  wallsDone: number; wallsTotal: number;
  /** Every poured piece of every floor, and how many of them are poured. */
  frameParts: FramePart[]; frameDone: number;
};
/** One wall on the plan between two points; an outer one has a window opening. */
type Seg = { a: [number, number]; b: [number, number]; open: boolean };
const around = (ring: [number, number][]): Seg[] => ring.flatMap((a, i) => { const b = ring[(i + 1) % ring.length]; return b ? [{ a, b, open: true }] : []; });
/** A wall with a window: sill, lintel and a pier at each end. */
function windowed(side: { ax: number; az: number; bx: number; bz: number }, y: number, h: number): Wall[] {
  const dx = side.bx - side.ax, dz = side.bz - side.az;
  const pier = (from: number, to: number): Wall => ({ ax: side.ax + dx * from, az: side.az + dz * from, bx: side.ax + dx * to, bz: side.az + dz * to, y: y + 0.9, h: h - 1.35 });
  return [{ ...side, y, h: 0.9 }, { ...side, y: y + h - 0.45, h: 0.45 }, pier(0, 0.22), pier(0.78, 1)];
}

const FLOOR = 3;
const SLAB = 0.24;
const BAY = 3.4;
const DEPTH = 12;
const GAP = 14;
/** Automatic visible space between neighbouring ground plates; saved X/Z offsets can reduce it to zero for adjoining blocks. */
export const BLOCK_PLOT_GAP = 0.5;
/** Depth of the pit below ground and thickness of the foundation slab at its bottom. */
export const PIT = 4;
const FOOT = 0.5;
const GROUND = 0.12;
const share = (value: number | null | undefined) => Math.max(0, Math.min(100, value ?? 0)) / 100;
const ROWS = [-DEPTH / 2 + 0.4, -1.6, 1.6, DEPTH / 2 - 0.4];

/** How the floors of a block split by its frame progress: poured floors, the one in work, and those still ahead. */
export function floorStates(floors: number, progress: number | null): { built: number; active: number | null } {
  const share = Math.max(0, Math.min(100, progress ?? 0)) / 100;
  const built = Math.min(floors, Math.floor(floors * share + 1e-6));
  return { built, active: share > 0 && built < floors ? built : null };
}

/** Size of every block and its place on the site before the site is centred; shared by the picture and the distance check so both read the same positions. */
function place(blocks: Block3D[]) {
  const sized = blocks.map(block => {
    const perFloor = block.floors > 0 && block.units > 0 ? Math.ceil(block.units / block.floors) : 6;
    const bays = Math.max(3, Math.min(9, Math.ceil(perFloor / 2) + 1));
    // A recognised outline keeps its real proportions; its longer side takes the size the block would have had.
    const outline = block.outline ? footprintMetres(block.outline, Math.max(bays * BAY, 16)) : null;
    return outline ? { block, bays, width: outline.width, depth: outline.depth, outline: outline.points, planWalls: outline.walls } : { block, bays, width: bays * BAY, depth: DEPTH, outline: null, planWalls: [] };
  });
  const cols = sized.length <= 1 ? 1 : sized.length <= 4 ? 2 : Math.ceil(Math.sqrt(sized.length));
  const rows = Math.ceil(sized.length / cols);
  const cellX = Math.max(BAY * 3, ...sized.map(item => item.width)) + GAP;
  const cellZ = Math.max(DEPTH, ...sized.map(item => item.depth)) + GAP + 3;
  // Saved offsets move one whole block, its pit, walls and labels together; recentring keeps the whole site in view.
  const placed = sized.map((item, index) => ({
    ...item,
    x: ((index % cols) - (cols - 1) / 2) * cellX + (item.block.position?.x ?? 0),
    z: (Math.floor(index / cols) - (rows - 1) / 2) * cellZ + (item.block.position?.z ?? 0),
  }));
  return { placed, cellX, cellZ };
}
/** One building on the site: centre and overall size on plan, in metres. */
export type BlockPlace = { id: string; name: string; x: number; z: number; width: number; depth: number };
export function siteLayout(blocks: Block3D[]): BlockPlace[] {
  return place(blocks).placed.map(item => ({ id: item.block.id, name: item.block.name, x: item.x, z: item.z, width: item.width, depth: item.depth }));
}
/** Clear distance between two buildings by their overall size on plan (not their ground plates): 0 when they touch, negative by how deep they run into each other. */
export function buildingGap(a: BlockPlace, b: BlockPlace): number {
  const dx = Math.abs(a.x - b.x) - (a.width + b.width) / 2, dz = Math.abs(a.z - b.z) - (a.depth + b.depth) / 2;
  const gap = dx <= 0 && dz <= 0 ? Math.max(dx, dz) : Math.hypot(Math.max(dx, 0), Math.max(dz, 0));
  return Math.round(gap * 100) / 100;
}
/** The closest other building to the given one, or null when it stands alone. */
export function nearestBuilding(places: BlockPlace[], id: string): { name: string; gap: number } | null {
  const own = places.find(item => item.id === id);
  if (!own) return null;
  return places.reduce<{ name: string; gap: number } | null>((best, other) => {
    if (other.id === id) return best;
    const gap = buildingGap(own, other);
    return !best || gap < best.gap ? { name: other.name, gap } : best;
  }, null);
}

/** Procedural frame of every block: slabs, columns and core walls per real floor, split into built, in-work and future parts. */
export function buildScene(blocks: Block3D[]): Scene3D {
  const scene: Scene3D = { solidSlabs: [], solidFrame: [], ghostSlabs: [], ghostFrame: [], formwork: [], pads: [], labels: [], spanX: 0, spanZ: 0, height: 0, shapes: [], plates: [], earth: [], plots: [], pits: [], pitBottoms: [], centres: [], walls: [], wallWork: [], wallAhead: [], basementWalls: [], wallsDone: 0, wallsTotal: 0, frameParts: [], frameDone: 0 };
  const { placed, cellX, cellZ } = place(blocks);
  const plotW = cellX - BLOCK_PLOT_GAP, plotD = cellZ - BLOCK_PLOT_GAP;
  const minX = placed.length ? Math.min(...placed.map(item => item.x - cellX / 2)) : -cellX / 2;
  const maxX = placed.length ? Math.max(...placed.map(item => item.x + cellX / 2)) : cellX / 2;
  const minZ = placed.length ? Math.min(...placed.map(item => item.z - cellZ / 2)) : 0;
  const maxZ = placed.length ? Math.max(...placed.map(item => item.z + cellZ / 2)) : 0;
  const centreX = (minX + maxX) / 2, centreZ = (minZ + maxZ) / 2;
  scene.spanX = maxX - minX;
  scene.spanZ = maxZ - minZ;
  placed.forEach(({ block, bays, width, depth, outline, planWalls, x: placedX, z: placedZ }) => {
    const x = placedX - centreX;
    const z = placedZ - centreZ;
    // Frame pieces marked by hand decide what is poured; otherwise the frame percent fills floor after floor.
    const hand = frameByHand(block.marks);
    const { built, active } = hand ? { built: 0, active: null } : floorStates(block.floors, block.progress);
    const poured = (floor: number, name: string, auto: 'solid' | 'work' | 'ghost') => hand ? (block.marks?.[`${floor}:${name}`] ? 'solid' : 'ghost') : auto;
    const note = (floor: number, name: string, box: Box, state: string) => { scene.frameParts.push({ box, id: `${block.id}|${floor}:${name}`, done: state === 'solid' }); if (state === 'solid') scene.frameDone++; };
    /** One column or core wall of a floor. */
    const piece = (floor: number, index: number, box: Box, auto: 'solid' | 'work' | 'ghost') => {
      const state = poured(floor, `m${index}`, auto);
      (state === 'solid' ? scene.solidFrame : state === 'work' ? scene.formwork : scene.ghostFrame).push(box);
      note(floor, `m${index}`, box, state);
    };
    const cores = bays >= 6 ? [-width / 4, width / 4] : [0];
    const wall = FLOOR - SLAB;
    const started = built > 0 || active != null || (hand && Object.keys(block.marks ?? {}).some(isFrameKey));
    // Every block with floors stands in its pit; the foundation in it is solid, in work or still ahead by the records.
    const dug = block.floors > 0;
    const footing = started || share(block.pit) >= 1 ? 'solid' : share(block.pit) > 0 ? 'work' : 'ghost';
    const holeW = width + 8, holeD = depth + 8, floorW = width + 3.6, floorD = depth + 3.6;
    scene.centres.push([x, z]);
    scene.plots.push([x, 0, z, plotW, 0.02, plotD]);
    if (dug) {
      const sz = (plotD - holeD) / 2, sx = (plotW - holeW) / 2;
      // Separate ground plates leave a visible gap; each has an opening over its own pit.
      for (const side of [-1, 1]) scene.earth.push([x, -GROUND / 2, z + side * (holeD + sz) / 2, plotW, GROUND, sz], [x + side * (holeW + sx) / 2, -GROUND / 2, z, sx, GROUND, holeD]);
      scene.pits.push({ blockId: block.id, frame: share(block.progress), x, z, topW: holeW, topD: holeD, bottomW: floorW, bottomD: floorD, depth: PIT });
      scene.pitBottoms.push([x, -PIT - 0.15, z, floorW, 0.3, floorD]);
    } else {
      scene.earth.push([x, -GROUND / 2, z, plotW, GROUND, plotD]);
      scene.pads.push([x, 0.08, z, width + 7, 0.04, depth + 8]);
    }
    const below = PIT - FOOT + 0.05;
    const basement = (posts: [number, number][]) => { if (dug) for (const [px, pz] of posts) (started ? scene.solidFrame : scene.ghostFrame).push([x + px, -PIT + FOOT + below / 2, z + pz, 0.45, below, 0.45]); };
    const basementFloor = -PIT + FOOT;
    // The basement is a storey of its own: a wall with a window between every two columns.
    const basementShell = (ring: [number, number][]) => {
      if (!dug) return;
      for (const { a, b } of around(ring)) for (const piece of windowed({ ax: x + a[0], az: z + a[1], bx: x + b[0], bz: z + b[1] }, basementFloor + SLAB, -basementFloor - SLAB + 0.05)) scene.basementWalls.push({ ...piece, kind: started ? 'solid' : 'ghost' });
      scene.labels.push({ text: 'Подвал', x: x - width / 2 - 1.3, y: basementFloor / 2, z: z + depth / 2 + 1.3, size: 1.25 });
    };
    // Separate pads and ground beams read as a real foundation; no giant orange rectangle fills the excavation.
    const foundation = (posts: [number, number][]) => {
      if (!dug) return;
      const boxes = footing === 'solid' ? scene.solidSlabs : footing === 'work' ? scene.formwork : scene.ghostSlabs;
      for (const [px, pz] of posts) boxes.push([x + px, -PIT + FOOT / 2, z + pz, 1.05, FOOT, 1.05]);
    };
    // Walls go up floor by floor and, on the floor in work, wall by wall: first around the building, then inside it.
    const laid = block.walls == null ? null : floorStates(block.floors, block.walls);
    const part = block.walls == null ? 0 : block.floors * share(block.walls) - (laid?.built ?? 0);
    const lay = (segs: Seg[], floor: number, base: number) => {
      const marks = wallsByHand(block.marks) ? block.marks : null;
      if (marks || laid) scene.wallsTotal += segs.length;
      const done = !laid ? -1 : floor < laid.built ? segs.length : floor === laid.active ? Math.round(part * segs.length) : -1;
      segs.forEach((seg, i) => {
        const key = `${floor}:${i}`, id = `${block.id}|${key}`;
        const side = { ax: x + seg.a[0], az: z + seg.a[1], bx: x + seg.b[0], bz: z + seg.b[1] };
        // Hand-made marks decide what is built; the masonry stage still leaves its current wall yellow.
        const working = i === done && floor === laid?.active;
        const state = marks ? (marks[key] ? 'done' : working ? 'work' : 'ahead') : i < done ? 'done' : working ? 'work' : 'ahead';
        if (state === 'ahead') { scene.wallAhead.push({ ...side, y: base, h: wall, id }); return; }
        if (state === 'done') scene.wallsDone++;
        const pieces = seg.open ? windowed(side, base, wall) : [{ ...side, y: base, h: wall }];
        (state === 'done' ? scene.walls : scene.wallWork).push(...pieces.map(piece => ({ ...piece, id })));
      });
    };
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
      const ring = posts.slice();
      for (let gx = -width / 2 + BAY; gx < width / 2; gx += BAY * 1.3) for (let gz = -depth / 2 + BAY; gz < depth / 2; gz += BAY * 1.3) if (insidePolygon(outline, gx, gz)) posts.push([gx, gz]);
      scene.plates.push({ shape, x, z, y: 0.05, h: SLAB, kind: started ? 'solid' : 'ghost' });
      if (dug) scene.plates.push({ shape, x, z, y: basementFloor, h: SLAB, kind: started ? 'solid' : 'ghost' });
      basementShell(ring);
      // Recognised walls keep their real position and identity; older schemes without walls use the outline shell.
      const segs: Seg[] = planWalls.length ? planWalls.map(wall => ({ a: wall.a, b: wall.b, open: wall.exterior })) : around(ring);
      foundation(posts);
      basement(posts);
      for (let floor = 0; floor < block.floors; floor++) {
        const base = floor * FLOOR + SLAB + 0.05;
        const solid = floor < built;
        const working = floor === active;
        const plate = poured(floor, 'p', working ? 'work' : solid ? 'solid' : 'ghost');
        scene.plates.push({ shape, x, z, y: base + wall, h: plate === 'work' ? 0.18 : SLAB, kind: plate });
        note(floor, 'p', [x, base + wall + SLAB / 2, z, width, SLAB, depth], plate);
        posts.forEach(([px, pz], i) => piece(floor, i, [x + px, base + wall / 2, z + pz, 0.45, wall, 0.45], solid || working ? 'solid' : 'ghost'));
        lay(segs, floor, base);
        scene.labels.push({ text: String(floor + 1), x: x - width / 2 - 1.3, y: base + wall / 2, z: z + depth / 2 + 1.3, size: 1.25 });
      }
      const top = block.floors * FLOOR + SLAB;
      scene.height = Math.max(scene.height, top);
      scene.labels.push({ text: block.name, x, y: top + 2.6, z, size: 3 });
      return;
    }
    (started ? scene.solidSlabs : scene.ghostSlabs).push([x, SLAB / 2 + 0.05, z, width + 1.2, SLAB, DEPTH + 1.2]);
    if (dug) (started ? scene.solidSlabs : scene.ghostSlabs).push([x, basementFloor + SLAB / 2, z, width, SLAB, depth]);
    const grid: [number, number][] = [];
    for (let bay = 0; bay <= bays; bay++) for (const row of ROWS) grid.push([-width / 2 + bay * BAY, row]);
    foundation(grid);
    if (dug) {
      const boxes = footing === 'solid' ? scene.solidSlabs : footing === 'work' ? scene.formwork : scene.ghostSlabs;
      for (const row of ROWS) boxes.push([x, -PIT + 0.22, z + row, width, 0.28, 0.32]);
      for (let bay = 0; bay <= bays; bay++) boxes.push([x - width / 2 + bay * BAY, -PIT + 0.22, z, 0.32, 0.28, DEPTH]);
    }
    basement(grid);
    const edge = DEPTH / 2 - 0.4;
    const ring: [number, number][] = [];
    for (let bay = 0; bay < bays; bay++) ring.push([-width / 2 + bay * BAY, -edge]);
    ring.push([width / 2, -edge], [width / 2, -1.6], [width / 2, 1.6]);
    for (let bay = 0; bay < bays; bay++) ring.push([width / 2 - bay * BAY, edge]);
    ring.push([-width / 2, edge], [-width / 2, 1.6], [-width / 2, -1.6]);
    basementShell(ring);
    // Inside: the corridor walls of every bay, then the walls between neighbouring flats.
    const segs = around(ring);
    for (let bay = 0; bay < bays; bay++) for (const row of [-1.6, 1.6]) segs.push({ a: [-width / 2 + bay * BAY, row], b: [-width / 2 + (bay + 1) * BAY, row], open: false });
    for (let bay = 1; bay < bays; bay++) for (const side of [-1, 1]) segs.push({ a: [-width / 2 + bay * BAY, side * 1.6], b: [-width / 2 + bay * BAY, side * edge], open: false });
    for (let floor = 0; floor < block.floors; floor++) {
      const base = floor * FLOOR + SLAB + 0.05;
      const mid = base + wall / 2;
      const top = base + wall + SLAB / 2;
      const solid = floor < built;
      const working = floor === active;
      const plate = poured(floor, 'p', working ? 'work' : solid ? 'solid' : 'ghost');
      const slabs = plate === 'solid' ? scene.solidSlabs : scene.ghostSlabs;
      const stands = solid || working ? 'solid' : 'ghost';
      note(floor, 'p', [x, top, z, width + 0.6, SLAB, DEPTH + 0.6], plate);
      if (plate === 'work') {
        for (const row of ROWS) scene.formwork.push([x, top, z + row, width, 0.18, 0.18]);
        for (let bay = 0; bay <= bays; bay += 2) scene.formwork.push([x - width / 2 + bay * BAY, top, z, 0.18, 0.18, DEPTH]);
      } else {
        slabs.push([x, top, z, width + 0.6, SLAB, DEPTH + 0.6]);
        for (let bay = 0; bay < bays; bay += 2) for (const side of [-1, 1]) slabs.push([x - width / 2 + (bay + 0.5) * BAY, top, z + side * (DEPTH / 2 + 0.85), BAY * 0.72, SLAB, 1.1]);
      }
      let index = 0;
      for (let bay = 0; bay <= bays; bay++) for (const row of ROWS) piece(floor, index++, [x - width / 2 + bay * BAY, mid, z + row, 0.45, wall, 0.45], stands);
      for (const centre of cores) for (const box of [[x + centre - 1.6, mid, z, 0.26, wall, 3.2], [x + centre + 1.6, mid, z, 0.26, wall, 3.2], [x + centre, mid, z - 1.6, 3.2, wall, 0.26]] as Box[]) piece(floor, index++, box, working ? 'work' : stands);
      for (const side of [-1, 1]) piece(floor, index++, [x + side * (width / 2), mid, z, 0.26, wall, 3.6], stands);
      lay(segs, floor, base);
      scene.labels.push({ text: String(floor + 1), x: x - width / 2 - 1.3, y: mid, z: z + DEPTH / 2 + 1.3, size: 1.25 });
    }
    const roof = block.floors * FLOOR + SLAB;
    scene.height = Math.max(scene.height, roof);
    scene.labels.push({ text: block.name, x, y: roof + 2.6, z, size: 3 });
  });
  return scene;
}

/** Poured share of the frame of every floor of one block, bottom floor first: pieces poured and pieces in all. */
export function frameByFloor(block: Block3D): { done: number; total: number }[] {
  const floors = Array.from({ length: Math.max(0, block.floors) }, () => ({ done: 0, total: 0 }));
  for (const part of buildScene([block]).frameParts) {
    const floor = floors[Number(part.id.slice(part.id.indexOf('|') + 1).split(':')[0])];
    if (!floor) continue;
    floor.total++;
    if (part.done) floor.done++;
  }
  return floors;
}

/** What to save when a wall or a frame piece is clicked: the first hand-made mark of a kind also keeps what the percent had already built. */
export function markRequest(scene: Scene3D, blocks: Block3D[], id: string): MarkRequest | null {
  const cut = id.indexOf('|');
  const blockId = id.slice(0, cut), key = id.slice(cut + 1);
  const block = blocks.find(item => item.id === blockId);
  if (cut < 0 || !block) return null;
  const frame = isFrameKey(key);
  const ids = frame ? scene.frameParts.flatMap(part => part.done ? [part.id] : []) : scene.walls.map(wall => wall.id ?? '');
  const done = new Set(ids.flatMap(item => item.startsWith(`${blockId}|`) ? [item.slice(cut + 1)] : []));
  const kept = (frame ? frameByHand(block.marks) : wallsByHand(block.marks)) ? [] : Array.from(done).filter(item => item !== key);
  return done.has(key) ? { blockId, add: kept, remove: [key] } : { blockId, add: [...kept, key], remove: [] };
}

/** The least-built excavation is the clearest one to inspect: a finished tower does not cover its own pit. */
export function preferredPit(scene: Scene3D): Pit | null {
  return scene.pits.reduce<Pit | null>((best, pit) => !best || pit.frame < best.frame ? pit : best, null);
}

/** Four sloping sides of an excavation, clockwise around its opening, and its floor last. */
export function pitQuads(pit: Pit): Point3D[][] {
  const ring = (w: number, d: number, y: number): Point3D[] => [
    [pit.x - w / 2, y, pit.z - d / 2], [pit.x + w / 2, y, pit.z - d / 2],
    [pit.x + w / 2, y, pit.z + d / 2], [pit.x - w / 2, y, pit.z + d / 2],
  ];
  const top = ring(pit.topW, pit.topD, 0);
  const bottom = ring(pit.bottomW, pit.bottomD, -pit.depth);
  return [...top.map((point, i) => {
    const next = (i + 1) % 4;
    return [point, top[next]!, bottom[next]!, bottom[i]!];
  }), bottom];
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
