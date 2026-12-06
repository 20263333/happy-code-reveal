import type { DashboardStats } from './dashboard.functions';
export type MonitoringStage = { project_id: string; name: string; progress: number; weight: number };
export type MonitoringBlock = {
  id: string; name: string; parent_id: string | null;
  stats: DashboardStats | null; progress: number | null; stages: MonitoringStage[] | null;
};
export type MonitoringMonth = { month: number; received: number; expenses: number; difference: number };
export type BlockDetail = { contracts: number; areaSold: number; areaTotal: number; overdue: number; floors: number };
export type SalesDay = { date: string; count: number; amount: number };
export type ReceiptDay = { date: string; first: number; repayment: number };
export type MonitoringDetail = {
  blocks: Record<string, BlockDetail>;
  overdue: number;
  expected: { month: string; amount: number }[];
  sales: SalesDay[];
  receipts: ReceiptDay[];
};
export type PeriodFigures = { contracts: number; received: number; spent: number };
export type PeriodKey = 'today' | 'yesterday' | 'week' | 'month' | 'prevMonth';
export type BlockMonitoringData = {
  blocks: MonitoringBlock[]; months: MonitoringMonth[] | null;
  detail: MonitoringDetail | null; periods: Record<PeriodKey, PeriodFigures | null>;
};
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
