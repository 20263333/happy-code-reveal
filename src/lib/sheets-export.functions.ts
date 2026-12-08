import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';

/** The spreadsheets live in the platform owner's Google account, so only a Super Admin may list or refresh them. */
async function requireSuperAdmin(userId: string): Promise<void> {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  const { data, error } = await (supabaseAdmin as unknown as { from: (table: string) => any }).from('platform_admins').select('user_id').eq('user_id', userId).maybeSingle();
  if (error) throw new Error('Санҷиши иҷозат нашуд');
  if (!data) throw new Error('Танҳо Super Admin');
}

export const listCompanySheetsForAdmin = createServerFn({ method: 'GET' })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireSuperAdmin(context.userId);
    const { listCompanySheets } = await import('./sheets-export.server');
    const { sheetsAvailable } = await import('./sheets-client.server');
    return { available: sheetsAvailable(), companies: await listCompanySheets() };
  });

export const syncCompanySheetForAdmin = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ company_id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    await requireSuperAdmin(context.userId);
    const { syncCompanySheet } = await import('./sheets-export.server');
    return syncCompanySheet(data.company_id);
  });
