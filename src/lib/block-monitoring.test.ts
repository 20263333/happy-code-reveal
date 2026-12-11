import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { loadBlockMonitoring } from './block-monitoring.server';
import { frameStages, monthRange, stagesAt, weightedProgress, monthlyCashflow, mapLimited, scheduleRemaining, isOverdue, periodRanges, percentChange } from './block-monitoring';
import type { DashboardStats } from './dashboard.functions';
import { BLOCK_PLOT_GAP, buildingGap, nearestBuilding, siteLayout, buildScene, floorStates, pitQuads, plateEdges, preferredPit, WALL_COLORS } from './monitoring-3d-model';
import { cleanBlockPosition, cleanFootprint, cleanFootprintDocument, footprintMetres } from './footprint';
const stats: DashboardStats = { projects: 0, customers: 1, apartmentsTotal: 10, sold: 2, available: 8, revenue: 1000, paymentsSum: 400, expensesSum: 150, totalDebt: 600, warehouse: 0, workers: 0, payingCustomers: 1, payFull: 0, payInst: 1 };
const company = '00000000-0000-0000-0000-000000000001';
function fixture(options: { noCompany?: boolean; failStats?: boolean; failStages?: boolean; failSales?: boolean; emptyDates?: boolean; outlines?: boolean } = {}) {
 const calls: { url: URL; body: Record<string, unknown> }[] = [];
 const client = createClient<Database>('https://monitoring.invalid', 'fictional-publishable-test-key', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async (input, init) => {
   const url = new URL(String(input));
   const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
   calls.push({ url, body });
   const table = url.pathname.split('/').pop();
   if (table === 'profiles') return Response.json(options.noCompany ? null : { company_id: company });
   if (table === 'companies') return Response.json(null);
   if (table === 'projects' && url.searchParams.get('select') === 'id,footprint') return Response.json(options.outlines ? [
    { id: 'a', footprint: { points: [[0.1, 0.1], [0.9, 0.1], [0.5, 0.9]], aspect: 1, position: { x: 2, z: 3 } } },
    { id: 'b', footprint: { position: { x: 6, z: -4 } } },
    { id: 'foreign', footprint: { points: [[0.1, 0.1], [0.9, 0.1], [0.5, 0.9]], aspect: 1 } },
   ] : [{ id: 'a', footprint: null }]);
   if (table === 'projects') return Response.json([
    { id: 'root', name: 'Root', parent_id: null, company_id: company },
    { id: 'a', name: 'A', parent_id: 'root', company_id: company },
    { id: 'b', name: 'B', parent_id: 'root', company_id: company },
    { id: 'foreign', name: 'Foreign', parent_id: 'root', company_id: 'other' },
   ]);
   if (table === 'project_stages') return options.failStages ? Response.json({ message: 'unavailable' }, { status: 403 }) : Response.json([{ project_id: 'a', name: 'Monolith', progress: 50, weight: 1 }]);
   if (table === 'dashboard_company_stats') return options.failStats ? Response.json({ message: 'unavailable' }, { status: 403 }) : Response.json(stats);
   if (table === 'apartments') return Response.json([{ id: 'apt1', project_id: 'a', area: 60 }, { id: 'apt2', project_id: 'a', area: 40 }]);
   if (table === 'floors') return Response.json([{ id: 'f1', project_id: 'a' }, { id: 'f2', project_id: 'a' }]);
   if (table === 'sales') return options.failSales ? Response.json({ message: 'unavailable' }, { status: 400 }) : Response.json([{ id: 's1', project_id: 'a', apartment_id: 'apt1', full_price: 1000, area_snapshot: null, created_at: '2026-12-03T08:00:00Z' }]);
   if (table === 'payment_schedule') return Response.json([
    { id: 'p1', sale_id: 's1', amount: 100, paid_amount: 30, due_date: '2026-12-05', status: 'pending' },
    { id: 'p2', sale_id: 's1', amount: 100, paid_amount: 0, due_date: '2026-11-05', status: 'paid' },
    { id: 'p3', sale_id: 's1', amount: 100, paid_amount: 0, due_date: '2026-12-06', status: 'pending' },
    { id: 'p4', sale_id: 's1', amount: 100, paid_amount: 0, due_date: '2027-01-06', status: 'pending' },
   ]);
   if (table === 'payments') return Response.json([
    { id: 'm1', sale_id: 's1', amount: 300, payment_date: '2026-12-03' },
    { id: 'm2', sale_id: 's1', amount: 50, payment_date: '2026-12-04' },
    { id: 'm3', sale_id: 's1', amount: 20, payment_date: '2026-12-04' },
    ...(options.emptyDates ? [{ id: 'm4', sale_id: 's1', amount: 999, payment_date: null }] : []),
   ]);
   if (table === 'expenses') return Response.json([
    { id: 'e1', category: 'concrete', amount: 100, expense_date: '2026-12-06' },
    { id: 'e2', category: 'concrete', amount: 40, expense_date: '2026-12-01' },
    { id: 'e3', category: 'salary', amount: 30, expense_date: '2026-12-05' },
    { id: 'e4', category: 'salary', amount: 5, expense_date: null },
   ]);
   if (table === 'stage_updates' && options.emptyDates) return Response.json([{ id: 'u1', project_id: 'a', stage_id: 'st', progress: 10, created_at: null }]);
   return Response.json([]);
  } },
 });
 return { client, calls };
}
test('blocks are tenant-scoped and roots are not double counted', async () => {
 const { client, calls } = fixture();
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.deepEqual(result.blocks.map(b => b.id), ['a','b']);
 assert.equal(result.blocks[0]?.stats?.totalDebt, 600);
 assert.equal(calls.find(c => c.url.pathname.endsWith('/projects'))?.url.searchParams.get('company_id'), `eq.${company}`);
 assert.equal(calls.find(c => c.url.pathname.endsWith('/project_stages'))?.url.searchParams.get('company_id'), `eq.${company}`);
 assert.equal(calls.some(c => JSON.stringify(c.body).includes('foreign')), false);
});
test('block filter is applied to rows and every monthly RPC', async () => {
 const { client, calls } = fixture();
 const result = await loadBlockMonitoring(client, 'user', { project_ids: ['b'], year: 2024, today: '2026-12-06' });
 assert.deepEqual(result.blocks.map(b => b.id), ['b']);
 for (const call of calls.filter(c => c.url.pathname.endsWith('/dashboard_company_stats'))) assert.deepEqual(call.body['_project_ids'], ['b']);
 assert.equal(calls.find(c => c.body['_from_date'] === '2024-02-01')?.body['_to_date'], '2024-02-29');
});
test('failed figures remain unavailable rather than zero', async () => {
 const { client } = fixture({ failStats: true, failStages: true });
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.equal(result.blocks.length, 2);
 assert.equal(result.blocks[0]?.stats, null);
 assert.equal(result.blocks[0]?.stages, null);
 assert.equal(result.months, null);
});
test('missing company cannot issue unscoped reads', async () => {
 const { client, calls } = fixture({ noCompany: true });
 await assert.rejects(() => loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' }));
 assert.equal(calls.some(c => c.url.pathname.endsWith('/projects')), false);
});
test('monthly difference uses confirmed receipts minus recorded expenses, not contract value', () => {
 assert.deepEqual(monthlyCashflow(1, stats), { month: 1, received: 400, expenses: 150, difference: 250 });
});
test('progress follows stage weights; missing stages are not zero completion', () => {
 assert.equal(weightedProgress([{ id:'1', project_id:'a', name:'one', progress:100, weight:1, updated_at:'2026-01-01' }, { id:'2', project_id:'a', name:'two', progress:0, weight:3, updated_at:'2026-01-01' }]), 25);
 assert.equal(weightedProgress([]), null);
});
test('parallel reads remain bounded and preserve block order', async () => {
 let active=0, max=0;
 const values=await mapLimited([1,2,3,4,5],2,async n=>{active++;max=Math.max(max,active);await Promise.resolve();active--;return n*2;});
 assert.equal(max,2);
 assert.deepEqual(values,[2,4,6,8,10]);
});

test('overdue counts only unpaid rows due before today; later rows are expected by month', async () => {
 const { client, calls } = fixture();
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.equal(result.detail?.overdue, 70);
 assert.equal(result.detail?.blocks['a']?.overdue, 70);
 assert.deepEqual(result.detail?.expected, [{ month: '2026-12', amount: 100 }, { month: '2027-01', amount: 100 }]);
 const sales = calls.find(c => c.url.pathname.endsWith('/sales'));
 assert.equal(sales?.url.searchParams.get('company_id'), `eq.${company}`);
 assert.equal(sales?.url.searchParams.get('status'), 'neq.cancelled');
 assert.equal(calls.find(c => c.url.pathname.endsWith('/payments'))?.url.searchParams.get('status'), 'eq.confirmed');
});
test('first confirmed payment of a contract is the first instalment, later ones are repayments', async () => {
 const { client } = fixture();
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.deepEqual(result.detail?.receipts, [{ date: '2026-12-03', first: 300, repayment: 0 }, { date: '2026-12-04', first: 0, repayment: 70 }]);
 assert.deepEqual(result.detail?.sales, [{ date: '2026-12-03', count: 1, amount: 1000 }]);
});
test('sold area falls back to the apartment area and floors are counted per block', async () => {
 const { client } = fixture();
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.deepEqual(result.detail?.blocks['a'], { contracts: 1, areaSold: 60, areaTotal: 100, overdue: 70 });
 assert.deepEqual(result.frame.floors, { a: 2 });
 assert.deepEqual(result.periods.today, { contracts: 1000, received: 400, spent: 150 });
});
test('a failed money read leaves the 3D floors and history available', async () => {
 const { client } = fixture({ failSales: true });
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.equal(result.detail, null);
 assert.deepEqual(result.frame, { floors: { a: 2 }, updates: [], outlines: {}, placements: {}, marks: {} });
});
test('a block without floors is still drawn as a named empty plot', () => {
 const scene = buildScene([{ id:'a', name:'A', floors:0, units:0, progress:null }]);
 assert.equal(scene.pads.length, 1);
 assert.deepEqual(scene.labels.map(label => label.text), ['A']);
});
test('schedule helpers: paid rows owe nothing, today is not overdue', () => {
 assert.equal(scheduleRemaining({ amount: 100, paid_amount: 0, status: 'paid' }), 0);
 assert.equal(scheduleRemaining({ amount: 100, paid_amount: 40, status: 'pending' }), 60);
 assert.equal(isOverdue('2026-12-06', '2026-12-06'), false);
 assert.equal(isOverdue('2026-12-05', '2026-12-06'), true);
});
test('summary periods: week is seven days, previous month is cut at the same day', () => {
 const ranges = periodRanges('2026-03-31');
 assert.deepEqual(ranges.week, ['2026-03-25', '2026-03-31']);
 assert.deepEqual(ranges.yesterday, ['2026-03-30', '2026-03-30']);
 assert.deepEqual(ranges.month, ['2026-03-01', '2026-03-31']);
 assert.deepEqual(ranges.prevMonth, ['2026-02-01', '2026-02-28']);
 assert.equal(percentChange(138, 100), 38);
 assert.equal(percentChange(10, 0), null);
});

test('history shows each stage as it was at the end of a month; the frame uses monolith stages when named', () => {
 const stages = [
  { id:'m', project_id:'a', name:'Монолит', progress:60, weight:1, updated_at:'2026-06-10' },
  { id:'k', project_id:'a', name:'Кладка', progress:20, weight:1, updated_at:'2026-05-02' },
 ];
 const updates = [
  { project_id:'a', stage_id:'m', progress:30, date:'2026-03-15' },
  { project_id:'a', stage_id:'m', progress:60, date:'2026-06-10' },
 ];
 assert.deepEqual(stagesAt(stages, updates, '2026-02').map(s => s.progress), [0, 0]);
 assert.deepEqual(stagesAt(stages, updates, '2026-04').map(s => s.progress), [30, 0]);
 assert.deepEqual(stagesAt(stages, updates, '2026-06').map(s => s.progress), [60, 20]);
 assert.deepEqual(frameStages(stages).map(s => s.id), ['m']);
 assert.deepEqual(frameStages([stages[1]!]).map(s => s.id), ['k']);
 assert.deepEqual(monthRange('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
 assert.equal(monthRange('2010-01', '2026-02').length, 60);
});
test('3D floors follow frame progress: poured floors are solid, the next one is in work', () => {
 assert.deepEqual(floorStates(10, 50), { built: 5, active: 5 });
 assert.deepEqual(floorStates(10, 0), { built: 0, active: null });
 assert.deepEqual(floorStates(10, null), { built: 0, active: null });
 assert.deepEqual(floorStates(10, 100), { built: 10, active: null });
 const scene = buildScene([{ id:'a', name:'A', floors:4, units:16, progress:50 }]);
 assert.equal(scene.labels.length, 6);
 assert.ok(scene.formwork.length > 0);
});
test('rows without a date are skipped instead of breaking the whole page', async () => {
 const { client } = fixture({ emptyDates: true });
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.equal(result.blocks.length, 2);
 assert.deepEqual(result.frame, { floors: { a: 2 }, updates: [], outlines: {}, placements: {}, marks: {} });
 assert.deepEqual(result.detail?.receipts, [{ date: '2026-12-03', first: 300, repayment: 0 }, { date: '2026-12-04', first: 0, repayment: 70 }]);
});
test('a recognised outline is kept only when it is a real shape inside the picture', () => {
 assert.equal(cleanFootprint({ points: [[0.1, 0.1], [0.9, 0.1]], aspect: 1 }), null);
 assert.equal(cleanFootprint({ points: [[0.5, 0.5], [0.51, 0.5], [0.5, 0.51]], aspect: 1 }), null);
 assert.deepEqual(cleanFootprint({ points: [[-1, 0.2], [0.8, 0.2], [0.8, 0.2], [0.8, 3], [0.1, 0.8], 'x'], aspect: 2 }), { points: [[0, 0.2], [0.8, 0.2], [0.8, 1], [0.1, 0.8]], aspect: 2 });
});
test('each block keeps an independent valid position, even without an uploaded outline', () => {
 const only = { position: { x: 12.5, z: -8 } };
 assert.deepEqual(cleanBlockPosition(only), only.position);
 assert.deepEqual(cleanFootprintDocument(only), only);
 assert.equal(cleanFootprint(only), null);
 const full = cleanFootprint({ points: [[0, 0], [1, 0], [1, 1], [0, 1]], aspect: 1, position: only.position });
 assert.deepEqual(full?.position, only.position);
 assert.deepEqual(cleanFootprintDocument({ points: [], position: { x: 999, z: -999 } }), { position: { x: 500, z: -500 } });
 assert.equal(cleanFootprintDocument({ points: [[0, 0], [1, 0]], position: only.position }), null, 'a damaged outline is not silently replaced by placement only');
});

test('neighbouring ground plates have a 50 cm automatic gap in both grid directions', () => {
 assert.equal(BLOCK_PLOT_GAP, 0.5);
 const block = (id: string, units = 48) => ({ id, name: id, floors: 12, units, progress: 50 });
 const scene = buildScene([block('a'), block('b', 72)]);
 const [a, b] = scene.plots;
 assert.ok(a && b);
 assert.equal(Math.abs(b[0] - a[0]) - (a[3] + b[3]) / 2, BLOCK_PLOT_GAP);
 const left = scene.earth.filter(box => box[0] < 0), right = scene.earth.filter(box => box[0] > 0);
 const earthGap = Math.min(...right.map(box => box[0] - box[3] / 2)) - Math.max(...left.map(box => box[0] + box[3] / 2));
 assert.equal(earthGap, BLOCK_PLOT_GAP, 'the visible ground, not only its border, is separated');
 const rows = buildScene([block('a'), block('b'), block('c')]);
 const first = rows.plots[0], below = rows.plots[2];
 assert.ok(first && below);
 assert.equal(Math.abs(below[2] - first[2]) - (first[5] + below[5]) / 2, BLOCK_PLOT_GAP);
});

test('a saved X offset can bring neighbouring ground plates fully together', () => {
 const a = { id: 'a', name: 'A', floors: 12, units: 48, progress: 50 };
 const b = { id: 'b', name: 'B', floors: 12, units: 48, progress: 50 };
 const scene = buildScene([{ ...a, position: { x: BLOCK_PLOT_GAP, z: 0 } }, b]);
 const [left, right] = scene.plots;
 assert.ok(left && right);
 const gap = Math.abs(right[0] - left[0]) - (left[3] + right[3]) / 2;
 assert.ok(Math.abs(gap) < 1e-9, `expected adjoining plots, got ${gap} m`);
});

test('saved X/Z placement moves one whole block relative to its neighbours and stays in camera bounds', () => {
 const a = { id: 'a', name: 'A', floors: 12, units: 48, progress: 50 };
 const b = { id: 'b', name: 'B', floors: 12, units: 48, progress: 50 };
 const before = buildScene([a, b]);
 const after = buildScene([{ ...a, position: { x: -12, z: 5 } }, b]);
 const dx = (scene: typeof before) => (scene.centres[1]?.[0] ?? 0) - (scene.centres[0]?.[0] ?? 0);
 const dz = (scene: typeof before) => (scene.centres[1]?.[1] ?? 0) - (scene.centres[0]?.[1] ?? 0);
 assert.ok(Math.abs(dx(after) - dx(before) - 12) < 1e-9);
 assert.ok(Math.abs(dz(after) - dz(before) + 5) < 1e-9);
 assert.ok(after.spanX > before.spanX && after.spanZ > before.spanZ);
 const name = after.labels.find(label => label.text === 'A');
 assert.equal(name?.x, after.centres[0]?.[0]);
 assert.equal(name?.z, after.centres[0]?.[1]);
 assert.equal(after.pits[0]?.x, after.centres[0]?.[0]);
 assert.equal(after.pits[0]?.z, after.centres[0]?.[1]);
});

test('3D of a block with a scheme follows the scheme: one plate per floor in the outline shape, built floors solid', () => {
 const outline = { points: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.5], [0.5, 0.5], [0.5, 0.9], [0.1, 0.9]] as [number, number][], aspect: 2 };
 const metres = footprintMetres(outline, 20);
 assert.equal(Math.round(metres.width), 20);
 assert.equal(Math.round(metres.depth), 10);
 const scene = buildScene([{ id: 'a', name: 'A', floors: 4, units: 0, progress: 50, outline }]);
 assert.equal(scene.shapes.length, 1);
 assert.equal(scene.shapes[0]?.length, 6);
 // Ground and basement slabs follow the outline, with one ceiling per above-ground floor.
 assert.deepEqual(scene.plates.map(plate => plate.kind), ['solid', 'solid', 'solid', 'solid', 'work', 'ghost']);
 assert.equal(scene.plates.filter(plate => plate.y < 0).length, 1);
 assert.ok(scene.solidSlabs.length > 1);
 assert.ok(scene.solidSlabs.every(box => box[3] <= 1.05 && box[5] <= 1.05));
 assert.ok(plateEdges(scene, 'solid').length > 0);
 const plain = buildScene([{ id: 'a', name: 'A', floors: 4, units: 0, progress: 50 }]);
 assert.equal(plain.plates.length, 0);
 assert.ok(plain.solidSlabs.length > 0);
});
test('outlines saved for blocks reach the 3D frame; a damaged one is ignored', async () => {
 const { client } = fixture({ outlines: true });
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.deepEqual(result.frame.outlines, { a: { points: [[0.1, 0.1], [0.9, 0.1], [0.5, 0.9]], aspect: 1, position: { x: 2, z: 3 } } });
 assert.deepEqual(result.frame.placements, { a: { x: 2, z: 3 }, b: { x: 6, z: -4 } });
});

test('without a graphics card the same blocks are still drawn, far block first and every name shown', async () => {
  const { flatScene } = await import('./monitoring-flat-model');
  const scene = buildScene([{ id: 'a', name: 'Блоки А', floors: 4, units: 16, progress: 50 }, { id: 'b', name: 'Блоки Б', floors: 0, units: 0, progress: null }]);
  const flat = flatScene(scene, 0.675, 0.52);
  assert.deepEqual(flat.labels.filter(label => label.size > 2).map(label => label.text), ['Блоки А', 'Блоки Б']);
  assert.ok(flat.faces.length > 50);
  assert.ok(flat.faces.every(face => face.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))));
  // Looked at from under the ground the picture is still complete, and what is lowest is painted last (nearest the viewer).
  const below = flatScene(buildScene([{ id: 'a', name: 'A', floors: 2, units: 4, progress: 0, pit: 50 }]), 0.675, -0.6);
  assert.ok(below.faces.length > 20 && below.faces.every(face => face.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))));
  assert.ok(!below.faces.some(face => face.color === '#5d605a'), 'from below the pit floor is not drawn, so the foundation shows');
  const above = flatScene(buildScene([{ id: 'a', name: 'A', floors: 2, units: 4, progress: 0, pit: 50 }]), 0.675, 0.52);
  assert.ok(above.faces.some(face => face.color === '#5d605a'), 'from above the dark slab at the pit floor is drawn');
  // Seen from the other side the nearer block changes, so the painting order changes with it.
  const first = (yaw: number) => flatScene(buildScene([{ id: 'a', name: 'A', floors: 2, units: 4, progress: 100 }, { id: 'b', name: 'B', floors: 2, units: 4, progress: 100 }]), yaw, 0.52).faces[3]?.points[0]?.[0];
  assert.notEqual(Math.sign(first(Math.PI / 2) ?? 0), Math.sign(first(-Math.PI / 2) ?? 0));
});
test('every block with floors stands in a pit; its foundation follows the records', () => {
 const idle = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 0, pit: 0 }]);
 assert.equal(idle.pits.length, 1, 'a block that has not started still shows its pit');
 assert.ok(idle.ghostSlabs.some(box => box[1] < 0), 'its foundation is still ahead');
 assert.ok(!idle.formwork.some(box => box[1] < 0) && !idle.solidSlabs.some(box => box[1] < 0));
 const plot = buildScene([{ id: 'a', name: 'A', floors: 0, units: 0, progress: null }]);
 assert.equal(plot.pits.length, 0, 'a block without floors is only a plot');
 assert.equal(plot.pads.length, 1);
 const digging = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 0, pit: 40 }]);
 assert.equal(digging.earth.length, 4);
 assert.equal(digging.pads.length, 0);
 assert.equal(digging.pits.length, 1);
 const pit = digging.pits[0]!;
 const slopes = pitQuads(pit);
 assert.equal(slopes.length, 5, 'four sides and the floor');
 assert.ok(pit.topW > pit.bottomW + 4 && pit.topD > pit.bottomD + 4, 'the opening is wider than the slab at the pit floor');
 assert.ok(pit.depth >= 4);
 assert.ok(slopes.flat(2).every(Number.isFinite));
 assert.ok(slopes.slice(0, 4).every(quad => quad[0]?.[1] === 0 && quad[2]?.[1] === -pit.depth));
 assert.ok(digging.formwork.some(box => box[1] < 0), 'the foundation in work sits below ground');
 const site = buildScene([{ id: 'built', name: 'Built', floors: 4, units: 16, progress: 80 }, { id: 'digging', name: 'Digging', floors: 4, units: 16, progress: 0, pit: 40 }]);
 assert.equal(preferredPit(site)?.blockId, 'digging', 'pit zoom chooses the excavation not covered by a finished frame');
 const framed = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 50 }]);
 assert.equal(framed.earth.length, 4);
 assert.ok(framed.solidSlabs.some(box => box[1] < 0));
 assert.ok(framed.solidFrame.some(box => box[1] < 0));
});
test('walls rise floor by floor from the masonry stage and are absent without one', async () => {
 const { stageShare, WALL_STAGES, PIT_STAGES } = await import('./block-monitoring');
 const stage = (name: string, progress: number) => ({ id: name, project_id: 'a', name, progress, weight: 1, updated_at: '' });
 const stages = [stage('Котлован', 100), stage('Кладка стен', 50), stage('Кровля', 0)];
 assert.equal(stageShare(stages, WALL_STAGES), 50);
 assert.equal(stageShare(stages, PIT_STAGES), 100);
 assert.equal(stageShare([stage('Кровля', 10)], WALL_STAGES), null);
 const none = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 100 }]);
 assert.equal(none.walls.length + none.wallWork.length, 0);
 const half = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 100, walls: 50 }]);
 // A floor has 12 outer walls with a window (sill, lintel, two piers) and 10 inner walls; two floors are finished and the next wall is in work.
 assert.equal(half.walls.length, 2 * (12 * 4 + 10));
 assert.equal(half.wallWork.length, 4);
 assert.deepEqual([half.wallsDone, half.wallsTotal], [44, 88]);
 assert.deepEqual([none.wallsDone, none.wallsTotal], [0, 0]);
 assert.ok(Math.max(...half.walls.map(wall => wall.y)) < 2 * 3 + 0.3);
 const part = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 100, walls: 12.5 }]);
 // Half of the first floor's 22 walls: eleven outer ones laid, the twelfth in work.
 assert.equal(part.walls.length, 11 * 4);
 assert.equal(part.wallsDone, 11);
});

test('spending is broken down by category for all time and for each day chip', async () => {
 const { client } = fixture();
 const result = await loadBlockMonitoring(client, 'user', { year: 2026, today: '2026-12-06' });
 assert.deepEqual(result.spent, {
  all: { concrete: 140, salary: 35 },
  today: { concrete: 100 },
  yesterday: { salary: 30 },
  week: { concrete: 140, salary: 30 },
 });
});
test('the standard stages drive the pit, the frame and the walls of the picture', async () => {
 const { DEFAULT_STAGES } = await import('./construction-repayment');
 const { frameStages, stageShare, PIT_STAGES, WALL_STAGES } = await import('./block-monitoring');
 assert.deepEqual([...DEFAULT_STAGES], ['Котлован', 'Монолит', 'Кладка', 'Электрика', 'Вода и канализация', 'Подъезд', 'Лифт', 'Фасад', 'Благоустройство']);
 const stages = DEFAULT_STAGES.map((name, i) => ({ id: name, project_id: 'a', name, progress: i === 0 ? 100 : i === 1 ? 60 : i === 2 ? 20 : 0, weight: 1, updated_at: '' }));
 assert.equal(stageShare(stages, PIT_STAGES), 100);
 assert.deepEqual(frameStages(stages).map(stage => stage.name), ['Монолит']);
 assert.equal(stageShare(stages, WALL_STAGES), 20);
});

test('basement walls and floor sit inside the pit without adding above-ground floors', () => {
 const scene = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 50 }]);
 // A windowed wall (four pieces) between every two of the 12 outer columns.
 assert.equal(scene.basementWalls.length, 12 * 4);
 assert.ok(scene.basementWalls.every(wall => wall.y < 0 && wall.y > -4 && wall.y + wall.h <= 0.05 + 1e-6));
 assert.ok(scene.pitBottoms.every(box => box[1] < -4 && box[3] > 3 * 3.4));
 assert.ok(scene.solidSlabs.some(box => box[1] < -3 && box[3] > 2 && box[5] > 2));
 assert.deepEqual(scene.labels.filter(label => /^\d+$/.test(label.text)).map(label => label.text), ['1', '2', '3', '4']);
});

test('future basement stays translucent and an empty plot has no basement', () => {
 const scene = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 0, pit: 100 }]);
 assert.equal(scene.basementWalls.length, 12 * 4);
 assert.ok(scene.basementWalls.every(wall => wall.kind === 'ghost'));
 assert.equal(buildScene([{ id: 'b', name: 'B', floors: 0, units: 0, progress: null }]).basementWalls.length, 0);
});

test('basement follows the uploaded outline and remains in the flat view from underneath', async () => {
 const { flatScene } = await import('./monitoring-flat-model');
 const outline = { points: [[0, 0], [1, 0], [1, 0.5], [0.5, 0.5], [0.5, 1], [0, 1]] as [number, number][], aspect: 1 };
 const scene = buildScene([{ id: 'a', name: 'A', floors: 3, units: 12, progress: 50, outline }]);
 assert.ok(scene.basementWalls.length >= 6 * 4 && scene.basementWalls.length % 4 === 0);
 assert.equal(scene.plates.find(plate => plate.y < 0)?.shape, 0);
 const points = scene.shapes[0];
 assert.ok(points);
 for (const [px, pz] of points) assert.ok(scene.basementWalls.some(wall => Math.abs(wall.ax - px) < 1e-6 && Math.abs(wall.az - pz) < 1e-6), 'a basement wall starts at every corner of the outline');
 const flat = flatScene(scene, 0.675, -0.6);
 assert.ok(flat.faces.some(face => face.color === '#c3c8ce'));
 assert.ok(flat.faces.every(face => face.points.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))));
});

test('walls marked by hand replace the masonry percent, and the first mark keeps what the percent had laid', async () => {
 const { markRequest } = await import('./monitoring-3d-model');
 const { applyWallMarks, cleanWallMarks, wallMarksAt } = await import('./wall-marks');
 const block = { id: 'a', name: 'A', floors: 4, units: 16, progress: 100, walls: 50 };
 const byPercent = buildScene([block]);
 assert.equal(byPercent.wallsDone + byPercent.wallAhead.length + 1, 88, 'every wall is laid, in work or still ahead');
 // Marking a wall on the top floor of a block that was drawn by percent keeps its 44 laid walls.
 const first = markRequest(byPercent, [block], 'a|3:5');
 assert.equal(first?.add.length, 45);
 assert.deepEqual(first?.remove, []);
 const marks = applyWallMarks(null, first?.add ?? [], [], '2026-12-10');
 const byHand = buildScene([{ ...block, marks }]);
 assert.deepEqual([byHand.wallsDone, byHand.wallsTotal, byHand.wallWork.length], [45, 88, 4]);
 assert.ok(byHand.walls.some(wall => wall.id === 'a|3:5'));
 // Clicking a marked wall removes only that mark; an empty list still means "marked by hand".
 assert.deepEqual(markRequest(byHand, [{ ...block, marks }], 'a|3:5'), { blockId: 'a', add: [], remove: ['3:5'] });
 assert.equal(buildScene([{ ...block, marks: {} }]).wallsDone, 0);
 assert.deepEqual(applyWallMarks({ '0:1': '2026-11-01' }, ['0:1', '0:2', 'bad'], [], '2026-12-10'), { '0:1': '2026-11-01', '0:2': '2026-12-10' });
 assert.deepEqual(wallMarksAt({ '0:1': '2026-11-01', '0:2': '2026-12-10' }, '2026-11'), { '0:1': '2026-11-01' });
 assert.equal(cleanWallMarks(null), null);
 assert.deepEqual(cleanWallMarks({ '0:1': '2026-11-01T10:00', x: 1 }), { '0:1': '2026-11-01' });
});

test('each recognised scheme wall reaches 3D separately and keeps its own mark key', () => {
 const outline = {
  points: [[0.1, 0.1], [0.9, 0.1], [0.9, 0.9], [0.1, 0.9]] as [number, number][], aspect: 1,
  walls: [
   { a: [0.1, 0.1] as [number, number], b: [0.9, 0.1] as [number, number], exterior: true },
   { a: [0.5, 0.1] as [number, number], b: [0.5, 0.9] as [number, number], exterior: false },
  ],
 };
 const cleaned = cleanFootprint(outline);
 assert.deepEqual(cleaned, outline);
 assert.equal(footprintMetres(outline, 20).walls.length, 2);
 const scene = buildScene([{ id: 'a', name: 'A', floors: 1, units: 2, progress: 100, walls: 100, outline }]);
 assert.deepEqual([scene.wallsDone, scene.wallsTotal], [2, 2]);
 assert.equal(scene.walls.length, 5, 'one windowed exterior wall and one solid interior wall');
 assert.deepEqual(new Set(scene.walls.map(wall => wall.id)), new Set(['a|0:0', 'a|0:1']));
});

test('wall states use natural concrete grey, construction yellow and unbuilt dark grey in both renderers', async () => {
 assert.deepEqual(WALL_COLORS, { built: '#aeb4b8', work: '#eab308', ahead: '#6b7280' });
 const { flatScene } = await import('./monitoring-flat-model');
 const scene = buildScene([{ id: 'a', name: 'A', floors: 4, units: 16, progress: 100, walls: 50 }]);
 const colors = new Set(flatScene(scene, 0.675, 0.52, 'walls').faces.map(face => face.color));
 assert.ok(colors.has(WALL_COLORS.built));
 assert.ok(colors.has(WALL_COLORS.work));
 assert.ok(colors.has(WALL_COLORS.ahead));
});

test('marking the yellow in-work wall moves it to the concrete-grey built set', async () => {
 const { markRequest } = await import('./monitoring-3d-model');
 const { applyWallMarks } = await import('./wall-marks');
 const block = { id: 'a', name: 'A', floors: 4, units: 16, progress: 100, walls: 50 };
 const before = buildScene([block]);
 const id = before.wallWork[0]?.id;
 assert.ok(id);
 const request = markRequest(before, [block], id);
 assert.ok(request);
 const marks = applyWallMarks(null, request.add, request.remove, '2026-12-11');
 const after = buildScene([{ ...block, marks }]);
 assert.ok(after.walls.some(wall => wall.id === id));
 assert.ok(!after.wallWork.some(wall => wall.id === id));
});

test('poured frame pieces are marked floor by floor and replace the frame percent without touching the walls', async () => {
 const { markRequest } = await import('./monitoring-3d-model');
 const { applyWallMarks, cleanWallMarks, frameByHand, wallsByHand } = await import('./wall-marks');
 const { flatScene } = await import('./monitoring-flat-model');
 const block = { id: 'a', name: 'A', floors: 4, units: 16, progress: 50, walls: 50 };
 const byPercent = buildScene([block]);
 const perFloor = byPercent.frameParts.length / 4;
 assert.ok(Number.isInteger(perFloor) && perFloor > 10, 'every floor has its own columns, core walls and plate');
 assert.equal(byPercent.frameParts.filter(part => part.id.endsWith(':p')).length, 4, 'one plate per floor');
 assert.ok(byPercent.frameDone >= perFloor * 2 && byPercent.frameDone < perFloor * 3, 'two floors are poured by the percent and the third is in work');
 // The first mark by hand, a column of the top floor, keeps what the percent had poured.
 const first = markRequest(byPercent, [block], 'a|3:m0');
 assert.equal(first?.add.length, byPercent.frameDone + 1);
 const marks = applyWallMarks(null, first?.add ?? [], [], '2026-12-11');
 const byHand = buildScene([{ ...block, marks }]);
 assert.equal(byHand.frameDone, byPercent.frameDone + 1);
 assert.ok(byHand.frameParts.some(part => part.id === 'a|3:m0' && part.done));
 assert.ok(byHand.frameParts.some(part => part.id === 'a|3:p' && !part.done), 'the plate of that floor is still ahead');
 // Walls keep following the masonry percent.
 assert.deepEqual([frameByHand(marks), wallsByHand(marks)], [true, false]);
 assert.equal(byHand.wallsDone, byPercent.wallsDone);
 // A second click removes only that piece.
 assert.deepEqual(markRequest(byHand, [{ ...block, marks }], 'a|3:m0'), { blockId: 'a', add: [], remove: ['3:m0'] });
 assert.deepEqual(cleanWallMarks({ '1:p': '2026-12-11', '1:m3': '2026-12-11', '1:x': '2026-12-11' }), { '1:p': '2026-12-11', '1:m3': '2026-12-11' });
 // The flat drawing makes every piece clickable only while the frame is being marked.
 const picks = (mode: false | 'walls' | 'frame') => new Set(flatScene(byHand, 0.675, 0.52, mode).faces.flatMap(face => face.wall ? [face.wall] : []));
 assert.ok(picks('frame').has('a|3:p') && picks('frame').has('a|0:m0'));
 assert.ok(!picks('walls').has('a|3:p'));
});

test('the frame of a block is reported floor by floor for the block card', async () => {
 const { frameByFloor } = await import('./monitoring-3d-model');
 const floors = frameByFloor({ id: 'a', name: 'A', floors: 4, units: 16, progress: 50 });
 assert.equal(floors.length, 4);
 assert.ok(floors[0]!.done === floors[0]!.total && floors[1]!.done === floors[1]!.total, 'the two lower floors are fully poured');
 assert.equal(floors[3]!.done, 0);
 const marked = frameByFloor({ id: 'a', name: 'A', floors: 4, units: 16, progress: 50, marks: { '3:p': '2026-12-11' } });
 assert.deepEqual(marked.map(floor => floor.done), [0, 0, 0, 1], 'by hand only the marked plate of the top floor counts');
});

test('distance between buildings: clear gap, touching is 0, overlap is negative, and saved X moves it', () => {
  const box = (id: string, x: number, z: number) => ({ id, name: id, x, z, width: 10, depth: 6 });
  assert.equal(buildingGap(box('a', 0, 0), box('b', 14, 0)), 4);
  assert.equal(buildingGap(box('a', 0, 0), box('b', 10, 0)), 0);
  assert.equal(buildingGap(box('a', 0, 0), box('b', 8, 0)), -2);
  assert.equal(buildingGap(box('a', 0, 0), box('b', 13, 10)), 5);
  const block = (id: string, x = 0) => ({ id, name: id, floors: 4, units: 16, progress: null, position: { x, z: 0 } });
  const auto = nearestBuilding(siteLayout([block('a'), block('b')]), 'a');
  const moved = nearestBuilding(siteLayout([block('a', 3), block('b')]), 'a');
  assert.ok(auto && moved);
  assert.equal(auto.name, 'b');
  assert.equal(Math.round((auto.gap - moved.gap) * 100) / 100, 3);
  assert.equal(nearestBuilding(siteLayout([block('a')]), 'a'), null);
});
