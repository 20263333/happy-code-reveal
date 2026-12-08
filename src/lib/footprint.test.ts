import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { requireOwnedBlock } from './footprint.server';

function client(owner: string) {
 return createClient<Database>('https://footprint.invalid', 'fictional-publishable-test-key', {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: async (input) => {
   const table = new URL(String(input)).pathname.split('/').pop();
   if (table === 'projects') return Response.json({ id: 'p', company_id: 'c' });
   return Response.json({ owner_user_id: owner });
  } },
 });
}
test('only the company owner may change the scheme of a block', async () => {
 assert.equal(await requireOwnedBlock(client('owner'), 'owner', 'p'), 'c');
 await assert.rejects(() => requireOwnedBlock(client('owner'), 'manager', 'p'));
});
