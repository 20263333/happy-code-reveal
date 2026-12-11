import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { DashboardStats } from './dashboard.functions';
import { cleanBlockPosition, cleanFootprint, type BlockPosition, type Footprint } from './footprint';
import { cleanWallMarks, type WallMarks } from './wall-marks';
import { addSpent, isOverdue, mapLimited, monthlyCashflow, periodRanges, scheduleRemaining, weightedProgress, type BlockDetail, type BlockMonitoringData, type MonitoringDetail, type MonitoringFrame, type PeriodFigures, type PeriodKey, type SpentBreakdown, type StageUpdate } from './block-monitoring';

export async function loadBlockMonitoring(client: SupabaseClient<Database>, userId: string, input: { project_ids?: string[] | null; year: number; today: string }): Promise<BlockMonitoringData> {
  const [profile, owned] = await Promise.all([
    client.from('profiles').select('company_id').eq('id', userId).maybeSingle(),
    client.from('companies').select('id').eq('owner_user_id', userId).maybeSingle(),
  ]);
  if (profile.error || owned.error) throw new Error('Маълумоти ширкат бор нашуд.');
  const companyId = profile.data?.company_id ?? owned.data?.id;
  if (!companyId) throw new Error('Ширкат муайян нашуд.');
  const projects = await client.from('projects').select('id,name,parent_id,company_id').eq('company_id', companyId).order('name');
  if (projects.error) throw new Error('Рӯйхати блокҳо бор нашуд.');
  const scoped = (projects.data ?? []).filter(p => p.company_id === companyId);
  const rootsWithBlocks = new Set(scoped.flatMap(p => p.parent_id ? [p.parent_id] : []));
  const blocks = scoped.filter(p => (p.parent_id || !rootsWithBlocks.has(p.id)) && (!input.project_ids || input.project_ids.includes(p.id)));
  const noPeriods: Record<PeriodKey, PeriodFigures | null> = { today: null, yesterday: null, week: null, month: null, prevMonth: null };
  if (!blocks.length) return { blocks: [], months: [], detail: null, frame: { floors: {}, updates: [], outlines: {}, placements: {}, marks: {} }, periods: noPeriods, spent: null };
  const ids = blocks.map(p => p.id);
  const stages = await client.from('project_stages').select('id,project_id,name,progress,weight,updated_at').eq('company_id', companyId).in('project_id', ids).order('sort_order');
  const readStats = async (projectIds: string[], from?: string, to?: string) => {
    try {
      const result = await client.rpc('dashboard_company_stats', {
        _project_ids: projectIds,
        ...(from ? { _from_date: from } : {}),
        ...(to ? { _to_date: to } : {}),
      });
      if (result.error) { logFailure('dashboard_company_stats', result.error); return null; }
      return result.data ? result.data as unknown as DashboardStats : null;
    } catch (error) { logFailure('dashboard_company_stats', error); return null; }
  };
  const [rows, months] = await Promise.all([
    mapLimited(blocks, 3, async block => {
      const blockStages = stages.error ? null : (stages.data ?? []).filter(s => s.project_id === block.id);
      return { id: block.id, name: block.name, parent_id: block.parent_id, stats: await readStats([block.id]), stages: blockStages, progress: blockStages ? weightedProgress(blockStages) : null };
    }),
    mapLimited(Array.from({ length: 12 }, (_, i) => i + 1), 3, async month => {
      const prefix = `${input.year}-${String(month).padStart(2, '0')}`;
      const last = new Date(Date.UTC(input.year, month, 0)).getUTCDate();
      const stats = await readStats(ids, `${prefix}-01`, `${prefix}-${last}`);
      return stats ? monthlyCashflow(month, stats) : null;
    }),
  ]);
  // Second wave only after the first has finished, so no more than six reads are ever waiting at once.
  const ranges = periodRanges(input.today);
  const keys = Object.keys(ranges) as PeriodKey[];
  const [figures, { detail, frame }] = await Promise.all([
    mapLimited(keys, 3, async key => {
      const stats = await readStats(ids, ranges[key][0], ranges[key][1]);
      return stats ? { contracts: stats.revenue, received: stats.paymentsSum, spent: stats.expensesSum } : null;
    }),
    // A row the server did not expect must cost only the figures it feeds, never the whole page.
    loadDetail(client, companyId, ids, input.today).catch((error: unknown) => {
      logFailure('detail', error);
      return { detail: null, frame: { floors: null, updates: null, outlines: null, placements: null, marks: null } satisfies MonitoringFrame };
    }),
  ]);
  const periods = { ...noPeriods };
  keys.forEach((key, i) => { periods[key] = figures[i] ?? null; });
  // Third wave, alone: expense rows by category for the card breakdown; same rows the totals count (expenses of the shown blocks).
  const spent: SpentBreakdown = { all: {}, today: {}, yesterday: {}, week: {} };
  const spentRead = await readPages('expenses', (from, to) => client.from('expenses').select('id,category,amount,expense_date').in('project_id', ids).order('id').range(from, to), row => addSpent(spent, row, ranges));
  return { blocks: rows, months: months.every(m => m !== null) ? months.filter(m => m !== null) : null, detail, frame, periods, spent: spentRead ? spent : null };
}

/** Names the failed read in the server log without row contents, so the owner's server shows why a figure is unavailable. */
function logFailure(what: string, error: unknown) {
  const info = error as { code?: unknown; message?: unknown } | null;
  console.error(`[monitoring] ${what} unavailable:`, String(info?.code ?? ''), String(info?.message ?? error).slice(0, 300));
}
/** A date column as text; a deployment whose column allows empty values yields '' instead of a crash. */
const day = (value: string | null | undefined, length = 10) => typeof value === 'string' ? value.slice(0, length) : '';

type Page<T> = PromiseLike<{ data: T[] | null; error: unknown }>;
/** Reads a query a page at a time and hands each row to onRow, so no whole table is held in memory. */
async function readPages<T>(what: string, page: (from: number, to: number) => Page<T>, onRow: (row: T) => void): Promise<boolean> {
  try {
    for (let from = 0; from < 200_000; from += 1000) {
      const { data, error } = await page(from, from + 999);
      if (error || !data) { logFailure(what, error); return false; }
      data.forEach(onRow);
      if (data.length < 1000) return true;
    }
  } catch (error) { logFailure(what, error); }
  return false;
}

/** Area, overdue debt, expected receipts and daily sales/receipts; same eligibility as the dashboard (live sales, confirmed payments).
 * Floors and stage history come back on their own, so a failed money read never hides the 3D picture. */
async function loadDetail(client: SupabaseClient<Database>, companyId: string, ids: string[], today: string): Promise<{ detail: MonitoringDetail | null; frame: MonitoringFrame }> {
  const floors: Record<string, number> = {};
  const blocks: Record<string, BlockDetail> = {};
  for (const id of ids) blocks[id] = { contracts: 0, areaSold: 0, areaTotal: 0, overdue: 0 };
  const area = new Map<string, number>();
  const saleProject = new Map<string, string>();
  const sales = new Map<string, { count: number; amount: number }>();
  const pending: { project: string; apartment: string; snapshot: number | null }[] = [];
  const first = await Promise.all([
    readPages('apartments', (from, to) => client.from('apartments').select('id,project_id,area').in('project_id', ids).order('id').range(from, to), row => {
      area.set(row.id, Number(row.area) || 0);
      const block = blocks[row.project_id];
      if (block) block.areaTotal += Number(row.area) || 0;
    }),
    readPages('floors', (from, to) => client.from('floors').select('id,project_id').in('project_id', ids).order('id').range(from, to), row => {
      if (row.project_id in blocks) floors[row.project_id] = (floors[row.project_id] ?? 0) + 1;
    }),
    readPages('sales', (from, to) => client.from('sales').select('id,project_id,apartment_id,full_price,area_snapshot,created_at').eq('company_id', companyId).in('project_id', ids).neq('status', 'cancelled').order('id').range(from, to), row => {
      const block = blocks[row.project_id];
      if (!block) return;
      saleProject.set(row.id, row.project_id);
      block.contracts += 1;
      pending.push({ project: row.project_id, apartment: row.apartment_id, snapshot: row.area_snapshot });
      const date = day(row.created_at);
      if (!date) return;
      const total = sales.get(date) ?? { count: 0, amount: 0 };
      total.count += 1; total.amount += Number(row.full_price) || 0;
      sales.set(date, total);
    }),
  ]);
  // Latest recorded progress of each stage per month; read alone so the wave stays within the read limit.
  const history = new Map<string, StageUpdate & { at: string }>();
  const historyRead = await readPages('stage_updates', (from, to) => client.from('stage_updates').select('id,project_id,stage_id,progress,created_at').in('project_id', ids).order('id').range(from, to), row => {
    const date = day(row.created_at);
    if (!date || !row.stage_id) return;
    const key = `${row.stage_id}|${date.slice(0, 7)}`;
    const previous = history.get(key);
    if (!previous || previous.at < row.created_at) history.set(key, { project_id: row.project_id, stage_id: row.stage_id, progress: Number(row.progress) || 0, date, at: row.created_at });
  });
  // Outlines recognised from uploaded plans; read on its own so a server without the column still shows the page.
  const outlines: Record<string, Footprint> = {};
  const placements: Record<string, BlockPosition> = {};
  const outlinesRead = await readPages('projects.footprint', (from, to) => client.from('projects').select('id,footprint').eq('company_id', companyId).in('id', ids).order('id').range(from, to), row => {
    const outline = row.id in blocks ? cleanFootprint(row.footprint) : null;
    const position = row.id in blocks ? cleanBlockPosition(row.footprint) : null;
    if (outline) outlines[row.id] = outline;
    if (position) placements[row.id] = position;
  });
  // Hand-made wall marks, read on their own for the same reason.
  const marks: Record<string, WallMarks> = {};
  const marksRead = await readPages('projects.wall_marks', (from, to) => client.from('projects').select('id,wall_marks').eq('company_id', companyId).in('id', ids).order('id').range(from, to), row => {
    const own = row.id in blocks ? cleanWallMarks(row.wall_marks) : null;
    if (own) marks[row.id] = own;
  });
  const frame: MonitoringFrame = {
    marks: marksRead ? marks : null,
    outlines: outlinesRead ? outlines : null,
    placements: outlinesRead ? placements : null,
    floors: first[1] ? floors : null,
    updates: historyRead ? Array.from(history.values()).map(({ at: _at, ...update }) => update).sort((a, b) => a.date.localeCompare(b.date)) : null,
  };
  if (!first[0] || !first[2]) return { detail: null, frame };
  for (const sale of pending) {
    const block = blocks[sale.project];
    if (block) block.areaSold += Number(sale.snapshot ?? area.get(sale.apartment) ?? 0);
  }
  const saleIds = Array.from(saleProject.keys());
  const chunks: string[][] = [];
  for (let i = 0; i < saleIds.length; i += 100) chunks.push(saleIds.slice(i, i + 100));
  let overdue = 0;
  const expected = new Map<string, number>();
  const receipts = new Map<string, { first: number; repayment: number }>();
  const done = await mapLimited(chunks, 3, async chunk => {
    const schedule = await readPages('payment_schedule', (from, to) => client.from('payment_schedule').select('id,sale_id,amount,paid_amount,due_date,status').in('sale_id', chunk).order('id').range(from, to), row => {
      const left = scheduleRemaining(row);
      if (!left) return;
      if (!day(row.due_date)) return;
      if (isOverdue(row.due_date, today)) {
        overdue += left;
        const block = blocks[saleProject.get(row.sale_id) ?? ''];
        if (block) block.overdue += left;
      } else {
        const month = row.due_date.slice(0, 7);
        expected.set(month, (expected.get(month) ?? 0) + left);
      }
    });
    if (!schedule) return false;
    // Ordered by sale and date, so the first row seen for a sale is its first payment.
    const seen = new Set<string>();
    return readPages('payments', (from, to) => client.from('payments').select('id,sale_id,amount,payment_date').in('sale_id', chunk).eq('status', 'confirmed').order('sale_id').order('payment_date').order('id').range(from, to), row => {
      const date = day(row.payment_date);
      if (!date) return;
      const total = receipts.get(date) ?? { first: 0, repayment: 0 };
      if (seen.has(row.sale_id)) total.repayment += Number(row.amount) || 0;
      else { seen.add(row.sale_id); total.first += Number(row.amount) || 0; }
      receipts.set(date, total);
    });
  });
  if (done.includes(false)) return { detail: null, frame };
  const sorted = <T,>(map: Map<string, T>) => Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  return { frame, detail: {
    blocks, overdue,
    expected: sorted(expected).map(([month, amount]) => ({ month, amount })),
    sales: sorted(sales).map(([date, v]) => ({ date, ...v })),
    receipts: sorted(receipts).map(([date, v]) => ({ date, ...v })),
  } };
}
