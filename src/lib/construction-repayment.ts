export type ProjectRow = { id: string; name: string; parent_id: string | null };
export type StageRow = { id: string; project_id: string; name: string; progress: number; weight: number | null; status: string; start_date: string | null; end_date: string | null };
export type SaleRow = { id: string; project_id: string; customer_id: string; apartment_id: string; sale_number: number | null; status: string; full_price: number; paid_amount: number };
export type ScheduleRow = { id: string; sale_id: string; due_date: string; amount: number; paid_amount: number; status: string };
export function weightedProgress(stages: StageRow[]) {
  const weight = stages.reduce((sum, row) => sum + Math.max(Number(row.weight ?? 1), 0), 0);
  return weight ? Math.round(stages.reduce((sum, row) => sum + Math.min(100, Math.max(Number(row.progress) || 0, 0)) * Math.max(Number(row.weight ?? 1), 0), 0) / weight) : 0;
}
export function repaymentTotals(rows: ScheduleRow[], today: string) {
  return rows.reduce((totals, row) => {
    const amount = Math.max(Number(row.amount) || 0, 0);
    const paid = Math.min(amount, Math.max(Number(row.paid_amount) || 0, 0));
    const remaining = amount - paid;
    totals.planned += amount; totals.paid += paid; totals.remaining += remaining;
    if (row.due_date < today) totals.overdue += remaining;
    return totals;
  }, { planned: 0, paid: 0, remaining: 0, overdue: 0 });
}
/** Weighted progress with one decimal, as shown in the block ring. */
export function exactProgress(stages: StageRow[]) {
  const weight = stages.reduce((sum, row) => sum + Math.max(Number(row.weight ?? 1), 0), 0);
  return weight ? Math.round(stages.reduce((sum, row) => sum + Math.min(100, Math.max(Number(row.progress) || 0, 0)) * Math.max(Number(row.weight ?? 1), 0), 0) / weight * 10) / 10 : 0;
}
/** Block badge: not started until any stage has progress, finished only when every stage is complete. */
export function blockStatus(stages: StageRow[]): 'none' | 'progress' | 'done' {
  if (!stages.some(row => Number(row.progress) > 0)) return 'none';
  return stages.every(row => Number(row.progress) >= 100) ? 'done' : 'progress';
}
export type ExpenseRow = { project_id: string | null; category: string; amount: number };
/** Recorded expenses of the shown blocks: total, by category and by block with each block's share of the total. */
export function siteMoney(expenses: ExpenseRow[], blockIds: string[]) {
  const ids = new Set(blockIds);
  const categories = new Map<string, number>();
  const blocks = new Map<string, number>(blockIds.map(id => [id, 0]));
  let total = 0;
  for (const row of expenses) {
    const amount = Number(row.amount) || 0;
    if (!row.project_id || !ids.has(row.project_id)) continue;
    total += amount;
    categories.set(row.category, (categories.get(row.category) ?? 0) + amount);
    blocks.set(row.project_id, (blocks.get(row.project_id) ?? 0) + amount);
  }
  return {
    total,
    categories: Array.from(categories, ([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount),
    blocks: blockIds.map(id => { const amount = blocks.get(id) ?? 0; return { id, amount, share: total > 0 ? Math.round(amount / total * 100) : 0 }; }),
  };
}
