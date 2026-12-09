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
