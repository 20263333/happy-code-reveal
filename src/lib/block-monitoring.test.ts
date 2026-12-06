import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { loadBlockMonitoring } from './block-monitoring.server';
import { weightedProgress, monthlyCashflow, mapLimited } from './block-monitoring';
import type { DashboardStats } from './dashboard.functions';
const stats: DashboardStats = { projects: 0, customers: 1, apartmentsTotal: 10, sold: 2, available: 8, revenue: 1000, paymentsSum: 400, expensesSum: 150, totalDebt: 600, warehouse: 0, workers: 0, payingCustomers: 1, payFull: 0, payInst: 1 };
const company = '00000000-0000-0000-0000-000000000001';
function fixture(options: { noCompany?: boolean; failStats?: boolean; failStages?: boolean } = {}) {
 const calls: { url: URL; body: Record<string, unknown> }[] = [];
 const client = createClient<Database>('https://monitoring.invalid', 'fictional-publishable-test-key', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async (input, init) => {
   const url = new URL(String(input));
   const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
   calls.push({ url, body });
   const table = url.pathname.split('/').pop();
   if (table === 'profiles') return Response.json(options.noCompany ? null : { company_id: company });
   if (table === 'companies') return Response.json(null);
   if (table === 'projects') return Response.json([
    { id: 'root', name: 'Root', parent_id: null, company_id: company },
    { id: 'a', name: 'A', parent_id: 'root', company_id: company },
    { id: 'b', name: 'B', parent_id: 'root', company_id: company },
    { id: 'foreign', name: 'Foreign', parent_id: 'root', company_id: 'other' },
   ]);
   if (table === 'project_stages') return options.failStages ? Response.json({ message: 'unavailable' }, { status: 403 }) : Response.json([{ project_id: 'a', name: 'Monolith', progress: 50, weight: 1 }]);
   if (table === 'dashboard_company_stats') return options.failStats ? Response.json({ message: 'unavailable' }, { status: 403 }) : Response.json(stats);
   return Response.json([]);
  } },
 });
 return { client, calls };
}
test('blocks are tenant-scoped and roots are not double counted', async () => {
 const { client, calls } = fixture();
 const result = await loadBlockMonitoring(client, 'user', { year: 2026 });
 assert.deepEqual(result.blocks.map(b => b.id), ['a','b']);
 assert.equal(result.blocks[0]?.stats?.totalDebt, 600);
 assert.equal(calls.find(c => c.url.pathname.endsWith('/projects'))?.url.searchParams.get('company_id'), `eq.${company}`);
 assert.equal(calls.find(c => c.url.pathname.endsWith('/project_stages'))?.url.searchParams.get('company_id'), `eq.${company}`);
 assert.equal(calls.some(c => JSON.stringify(c.body).includes('foreign')), false);
});
test('block filter is applied to rows and every monthly RPC', async () => {
 const { client, calls } = fixture();
 const result = await loadBlockMonitoring(client, 'user', { project_ids: ['b'], year: 2024 });
 assert.deepEqual(result.blocks.map(b => b.id), ['b']);
 for (const call of calls.filter(c => c.url.pathname.endsWith('/dashboard_company_stats'))) assert.deepEqual(call.body['_project_ids'], ['b']);
 assert.equal(calls.find(c => c.body['_from_date'] === '2024-02-01')?.body['_to_date'], '2024-02-29');
});
test('failed figures remain unavailable rather than zero', async () => {
 const { client } = fixture({ failStats: true, failStages: true });
 const result = await loadBlockMonitoring(client, 'user', { year: 2026 });
 assert.equal(result.blocks.length, 2);
 assert.equal(result.blocks[0]?.stats, null);
 assert.equal(result.blocks[0]?.stages, null);
 assert.equal(result.months, null);
});
test('missing company cannot issue unscoped reads', async () => {
 const { client, calls } = fixture({ noCompany: true });
 await assert.rejects(() => loadBlockMonitoring(client, 'user', { year: 2026 }));
 assert.equal(calls.some(c => c.url.pathname.endsWith('/projects')), false);
});
test('monthly difference uses confirmed receipts minus recorded expenses, not contract value', () => {
 assert.deepEqual(monthlyCashflow(1, stats), { month: 1, received: 400, expenses: 150, difference: 250 });
});
test('progress follows stage weights; missing stages are not zero completion', () => {
 assert.equal(weightedProgress([{ project_id:'a', name:'one', progress:100, weight:1 }, { project_id:'a', name:'two', progress:0, weight:3 }]), 25);
 assert.equal(weightedProgress([]), null);
});
test('parallel reads remain bounded and preserve block order', async () => {
 let active=0, max=0;
 const values=await mapLimited([1,2,3,4,5],2,async n=>{active++;max=Math.max(max,active);await Promise.resolve();active--;return n*2;});
 assert.equal(max,2);
 assert.deepEqual(values,[2,4,6,8,10]);
});
