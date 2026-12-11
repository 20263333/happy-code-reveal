import { it } from 'node:test';
import assert from 'node:assert/strict';
import { blockMoney, floorElements, floorShare, stageMoney } from './block-card';

const block = { id: 'b', name: 'A', floors: 3, units: 0, progress: 0 };

it('lists every floor with its columns, stiffening walls, plate and walls', () => {
  const floors = floorElements(block);
  assert.equal(floors.length, 3);
  for (const floor of floors) {
    assert.equal(floor.groups.plate.length, 1);
    assert.ok(floor.groups.columns.length > 0 && floor.groups.cores.length > 0 && floor.groups.walls.length > 0);
    assert.equal(floor.groups.columns[0]?.label, 'К-1');
  }
});

it('a hand mark finishes only that element of that floor', () => {
  const floors = floorElements({ ...block, marks: { '1:p': '2026-01-01', '1:0': '2026-01-02' } });
  assert.equal(floors[1]?.groups.plate[0]?.state, 'done');
  assert.equal(floors[0]?.groups.plate[0]?.state, 'ahead');
  assert.equal(floors[1]?.groups.walls[0]?.state, 'done');
  assert.equal(floors[1]?.groups.walls[1]?.state, 'ahead');
  const first = floors[1], second = floors[2];
  assert.ok(first && second);
  assert.equal(floorShare(first, ['plate']), 100);
  assert.equal(floorShare(second, ['columns', 'cores', 'plate']), 0);
});

it('splits block money into materials and labour, by floor, and counts what brigades are still owed', () => {
  const money = blockMoney([
    { category: 'concrete', amount: 1000, floor_id: 'f1' }, { category: 'salary', amount: 300, floor_id: null }, { category: 'concrete', amount: 200, floor_id: 'f1' },
  ], [{ total_amount: 500, paid_amount: 350 }]);
  assert.equal(money.total, 1500);
  assert.equal(money.materials, 1200);
  assert.equal(money.labour, 300);
  assert.equal(money.floors.get('f1'), 1200);
  assert.equal(money.floors.get(null), 300);
  assert.deepEqual(money.categories[0], { category: 'concrete', amount: 1200 });
  assert.equal(money.debt, 150);
});

it('stage money: plan minus spending of that stage; spending without a stage is never spread over stages', () => {
  const result = stageMoney(
    [{ id: 's1', name: 'Монолит', progress: 40 }, { id: 's2', name: 'Кладка', progress: 0 }],
    [{ id: 's1', budget: 1000 }, { id: 's2', budget: null }],
    [{ stage_id: 's1', amount: 300 }, { stage_id: 's1', amount: 900 }, { stage_id: null, amount: 50 }, { stage_id: 'gone', amount: 5 }],
  );
  assert.deepEqual(result.rows.map(row => [row.plan, row.spent, row.left]), [[1000, 1200, -200], [null, 0, null]]);
  assert.equal(result.unassigned, 55);
});
