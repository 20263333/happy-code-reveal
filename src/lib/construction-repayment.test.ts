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
import { blockStatus, exactProgress, siteMoney } from './construction-repayment';
const stage = { id: 's', project_id: 'p', name: 'stage', status: 'planned', start_date: null, end_date: null };
it('block ring keeps one decimal and the badge follows stage progress', () => {
  assert.equal(exactProgress([{ ...stage, progress: 100, weight: 1 }, { ...stage, progress: 46, weight: 1 }, { ...stage, progress: 0, weight: 1 }]), 48.7);
  assert.equal(blockStatus([{ ...stage, progress: 0, weight: 1 }]), 'none');
  assert.equal(blockStatus([]), 'none');
  assert.equal(blockStatus([{ ...stage, progress: 100, weight: 1 }, { ...stage, progress: 0, weight: 1 }]), 'progress');
  assert.equal(blockStatus([{ ...stage, progress: 100, weight: 1 }]), 'done');
});
it('site money counts only the shown blocks and gives each block its share', () => {
  const money = siteMoney([
    { project_id: 'a', category: 'concrete', amount: 300 }, { project_id: 'b', category: 'rebar', amount: 100 },
    { project_id: 'a', category: 'rebar', amount: 400 }, { project_id: 'other', category: 'rebar', amount: 999 }, { project_id: null, category: 'rent', amount: 50 },
  ], ['a', 'b', 'c']);
  assert.equal(money.total, 800);
  assert.deepEqual(money.categories, [{ category: 'rebar', amount: 500 }, { category: 'concrete', amount: 300 }]);
  assert.deepEqual(money.blocks, [{ id: 'a', amount: 700, share: 88 }, { id: 'b', amount: 100, share: 13 }, { id: 'c', amount: 0, share: 0 }]);
});
