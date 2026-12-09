import { it } from 'node:test';
import assert from 'node:assert/strict';
import { repaymentTotals, weightedProgress } from './construction-repayment';
it('construction uses stage weights rather than averaging blocks', () => {
  const base = { id: 's', project_id: 'p', name: 'stage', status: 'planned', start_date: null, end_date: null };
  assert.equal(weightedProgress([{ ...base, progress: 100, weight: 1 }, { ...base, progress: 0, weight: 3 }]), 25);
  assert.equal(weightedProgress([]), 0);
});
it('repayment counts partial payments and only past-date debt as overdue', () => {
  const base = { id: 's', sale_id: 'sale', status: 'pending' };
  assert.deepEqual(repaymentTotals([{ ...base, due_date: '2026-12-01', amount: 1000, paid_amount: 400 }, { ...base, due_date: '2026-12-09', amount: 2000, paid_amount: 0 }], '2026-12-09'), { planned: 3000, paid: 400, remaining: 2600, overdue: 600 });
});
