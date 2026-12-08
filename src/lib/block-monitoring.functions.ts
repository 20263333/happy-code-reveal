import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
const schema = z.object({ project_ids: z.array(z.string().uuid()).max(500).nullable().optional(), year: z.number().int().min(2000).max(2100), today: z.string().date() });
// POST: the chosen blocks travel in the request body, because a long list in the address is rejected by the VPS proxy.
export const getBlockMonitoring = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => schema.parse(input))
  .handler(async ({ data, context }) => {
    const { loadBlockMonitoring } = await import('./block-monitoring.server');
    return loadBlockMonitoring(context.supabase, context.userId, data);
  });
