import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildTabs, writeBatches, type CompanyRecords } from './sheets-export';
import { allowedSheetsCall } from './sheets-client.server';

const records: CompanyRecords = {
  customers: [{ id: 'c1', fullname: 'Алиев Али', phone: '900000000', passport_series: 'A', passport_number: '1234567', address: 'Душанбе, Рӯдакӣ 1', created_at: '2026-01-05T10:00:00Z' }],
  projects: [{ id: 'p0', name: 'ЖК Орзу', parent_id: null }, { id: 'p1', name: 'Блоки А', parent_id: 'p0' }],
  apartments: [{ id: 'a1', apartment_number: '12', area: 60 }],
  sales: [{ id: 's1', sale_number: 1, project_id: 'p1', apartment_id: 'a1', customer_id: 'c1', full_price: 500000, paid_amount: 100000, remaining_amount: 400000, currency: 'TJS', installment_months: 12, status: 'active', created_at: '2026-02-01T00:00:00Z' }],
  payments: [{ id: 'pay1', sale_id: 's1', amount: 100000, currency: 'TJS', payment_date: '2026-02-01', payment_method: 'cash', status: 'confirmed', note: '=HYPERLINK("x")' }],
  expenses: [], items: [], receipts: [], issues: [],
};

test('the customer tab carries passport and address, as the owner chose', () => {
  const tab = buildTabs(records)[0]!;
  assert.equal(tab.title, 'Мизоҷон');
  assert.ok(tab.rows[0].includes('A 1234567'));
  assert.ok(tab.rows[0].includes('Душанбе, Рӯдакӣ 1'));
});

test('a contract row names its block under the complex, apartment and customer', () => {
  const row = buildTabs(records)[1]!.rows[0]!;
  assert.deepEqual(row.slice(0, 6), [1, '2026-02-01', 'ЖК Орзу / Блоки А', '12', 60, 'Алиев Али']);
  assert.equal(row[7], 500000);
});

test('a payment row is tied to its contract number and customer', () => {
  const row = buildTabs(records)[2]!.rows[0]!;
  assert.equal(row[2], 1);
  assert.equal(row[4], 'Алиев Али');
  assert.equal(row[5], 100000);
});

test('large tabs are written in several requests without losing or repeating rows', () => {
  const rows = Array.from({ length: 12 }, (_, index) => [index]);
  const batches = writeBatches([{ title: 'T', header: ['h'], rows }], 5);
  assert.equal(batches.length, 3);
  assert.deepEqual(batches.flat().map(part => part.range), ["'T'!A1", "'T'!A6", "'T'!A11"]);
  assert.equal(batches.flat().flatMap(part => part.values).length, 13);
});

test('the relay allows only the spreadsheet calls the copy needs', () => {
  assert.equal(allowedSheetsCall('POST', '/v4/spreadsheets'), true);
  assert.equal(allowedSheetsCall('POST', '/v4/spreadsheets/abcdefghijkl/values:batchUpdate'), true);
  assert.equal(allowedSheetsCall('GET', '/v4/spreadsheets/abcdefghijkl/values/A1:Z9'), false);
  assert.equal(allowedSheetsCall('POST', '/v4/spreadsheets/abcdefghijkl/../../drive/v3/files'), false);
});
