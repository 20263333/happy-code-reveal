import type { DashboardStats } from './dashboard.functions';
export type MonitoringStage = { project_id: string; name: string; progress: number; weight: number };
export type MonitoringBlock = {
  id: string; name: string; parent_id: string | null;
  stats: DashboardStats | null; progress: number | null; stages: MonitoringStage[] | null;
};
export type MonitoringMonth = { month: number; received: number; expenses: number; difference: number };
export type BlockMonitoringData = { blocks: MonitoringBlock[]; months: MonitoringMonth[] | null };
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
