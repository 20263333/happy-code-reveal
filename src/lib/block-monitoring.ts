import type { BlockPosition, Footprint } from './footprint';
import type { WallMarks } from './wall-marks';
import type { DashboardStats } from './dashboard.functions';
export type MonitoringStage = { id: string; project_id: string; name: string; progress: number; weight: number; updated_at: string };
/** Latest recorded progress of a stage within one month. */
export type StageUpdate = { project_id: string; stage_id: string; progress: number; date: string };
export type MonitoringBlock = {
  id: string; name: string; parent_id: string | null;
  stats: DashboardStats | null; progress: number | null; stages: MonitoringStage[] | null;
};
export type MonitoringMonth = { month: number; received: number; expenses: number; difference: number };
export type BlockDetail = { contracts: number; areaSold: number; areaTotal: number; overdue: number };
export type SalesDay = { date: string; count: number; amount: number };
export type ReceiptDay = { date: string; first: number; repayment: number };
export type MonitoringDetail = {
  blocks: Record<string, BlockDetail>;
  overdue: number;
  expected: { month: string; amount: number }[];
  sales: SalesDay[];
  receipts: ReceiptDay[];
};
/** What the 3D picture needs: floor count per block and recorded stage progress history; each is null when it could not be read. */
/** floors, stage history and outlines recognised from uploaded plans; each is null when its own read failed. */
export type MonitoringFrame = { floors: Record<string, number> | null; updates: StageUpdate[] | null; outlines: Record<string, Footprint> | null;
  /** Independent site offset per block, including blocks that use the standard shape. */
  placements: Record<string, BlockPosition> | null;
  /** Walls marked by hand per block; null when the read failed, and then the masonry percent draws the walls. */
  marks: Record<string, WallMarks> | null };
export type PeriodFigures = { contracts: number; received: number; spent: number };
export type PeriodKey = 'today' | 'yesterday' | 'week' | 'month' | 'prevMonth';
export type SpentKey = 'all' | 'today' | 'yesterday' | 'week';
/** Recorded expenses by category, for all time and for each summary chip. */
export type SpentBreakdown = Record<SpentKey, Record<string, number>>;
export type BlockMonitoringData = {
  blocks: MonitoringBlock[]; months: MonitoringMonth[] | null;
  detail: MonitoringDetail | null; frame: MonitoringFrame; periods: Record<PeriodKey, PeriodFigures | null>;
  /** null when the expense rows could not be read; the card totals do not depend on it. */
  spent: SpentBreakdown | null;
};
/** Adds one expense to its category: always to the all-time sum, and to a chip only when its date falls inside that chip's range. */
export function addSpent(into: SpentBreakdown, row: { category: string | null; amount: number | null; expense_date: string | null }, ranges: Record<PeriodKey, [string, string]>): void {
  const amount = Number(row.amount) || 0;
  const category = row.category || 'other';
  const date = typeof row.expense_date === 'string' ? row.expense_date.slice(0, 10) : '';
  for (const key of ['all', 'today', 'yesterday', 'week'] as const) {
    if (key !== 'all' && (!date || date < ranges[key][0] || date > ranges[key][1])) continue;
    into[key][category] = (into[key][category] ?? 0) + amount;
  }
}
/** Unpaid part of one schedule row; a row marked paid owes nothing even when its paid amount was never filled. */
export function scheduleRemaining(row: { amount: number; paid_amount: number | null; status: string }): number {
  if (row.status === 'paid') return 0;
  return Math.max(0, Number(row.amount) - Number(row.paid_amount ?? 0));
}
/** A row is overdue only when its due date is strictly before today. */
export function isOverdue(dueDate: string, today: string): boolean {
  return dueDate.slice(0, 10) < today;
}
export function shiftDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
/** Date ranges for the summary chips; the previous month is cut at the same day so the comparison is like for like. */
export function periodRanges(today: string): Record<PeriodKey, [string, string]> {
  const [y = 0, m = 1, d = 1] = today.split('-').map(Number);
  const prevLast = new Date(Date.UTC(y, m - 1, 0));
  const prev = prevLast.toISOString().slice(0, 8);
  const prevDay = String(Math.min(d, prevLast.getUTCDate())).padStart(2, '0');
  const yesterday = shiftDate(today, -1);
  return {
    today: [today, today], yesterday: [yesterday, yesterday], week: [shiftDate(today, -6), today],
    month: [`${today.slice(0, 8)}01`, today], prevMonth: [`${prev}01`, `${prev}${prevDay}`],
  };
}
/** Percent change against the earlier value; unknown when there is nothing to compare with. */
export function percentChange(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  return Math.round(((current - previous) / previous) * 100);
}
export function weightedProgress(stages: MonitoringStage[]): number | null {
  if (!stages.length) return null;
  const weight = stages.reduce((sum, stage) => sum + Math.max(0, stage.weight), 0);
  if (!weight) return null;
  return Math.round(stages.reduce((sum, stage) => sum + Math.max(0, Math.min(100, stage.progress)) * Math.max(0, stage.weight), 0) / weight);
}
export function monthlyCashflow(month: number, stats: DashboardStats): MonitoringMonth {
  return { month, received: stats.paymentsSum, expenses: stats.expensesSum, difference: stats.paymentsSum - stats.expensesSum };
}
export async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Map<number, R>();
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor++;
      const item = items[index];
      if (item !== undefined) results.set(index, await fn(item));
    }
  }));
  return items.flatMap((_, index) => { const value = results.get(index); return value === undefined ? [] : [value]; });
}

/** Stages that describe the load-bearing frame; when none is named so, every stage counts. */
export function frameStages(stages: MonitoringStage[]): MonitoringStage[] {
  const named = stages.filter(stage => /монолит|каркас|бетон|скелет/i.test(stage.name));
  return named.length ? named : stages;
}
/** Stage names that mean the pit and foundation, and those that mean laying the walls. */
export const PIT_STAGES = /котлован|фундамент|земл|замин|таҳкурс|пойдевор|нулев/i;
export const WALL_STAGES = /кладк|стен|девор|кирпич|хишт|перегород/i;
/** Progress of the stages whose name matches; unknown when the block has no such stage. */
export function stageShare(stages: MonitoringStage[], pattern: RegExp): number | null {
  const named = stages.filter(stage => pattern.test(stage.name));
  return named.length ? weightedProgress(named) : null;
}
/** Stages as they stood at the end of a month (YYYY-MM): the latest recorded update up to then; a stage with no recorded history counts from the month it was last edited. */
export function stagesAt(stages: MonitoringStage[], updates: StageUpdate[], month: string): MonitoringStage[] {
  return stages.map(stage => {
    const own = updates.filter(update => update.stage_id === stage.id);
    if (!own.length) return (stage.updated_at ?? '').slice(0, 7) <= month ? stage : { ...stage, progress: 0 };
    const past = own.filter(update => update.date.slice(0, 7) <= month).sort((a, b) => a.date.localeCompare(b.date));
    return { ...stage, progress: past.at(-1)?.progress ?? 0 };
  });
}
/** Every month (YYYY-MM) from first to last inclusive, keeping only the most recent ones when the span is long. */
export function monthRange(first: string, last: string, max = 60): string[] {
  const index = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1;
  const end = index(last);
  const start = Math.max(Math.min(index(first), end), end - max + 1);
  return Array.from({ length: end - start + 1 }, (_, i) => `${Math.floor((start + i) / 12)}-${String(((start + i) % 12) + 1).padStart(2, '0')}`);
}
