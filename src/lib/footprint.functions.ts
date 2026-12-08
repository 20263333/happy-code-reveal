import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { cleanFootprint } from './footprint';

const image = z.string().max(6_000_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/);

/** Recognises the building outline on an uploaded plan; nothing is saved until the owner confirms it. */
export const recognizeFootprint = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ project_id: z.string().uuid(), image, aspect: z.number().min(0.2).max(5) }).parse(input))
  .handler(async ({ data, context }) => {
    const { requireOwnedBlock, recogniseFootprint } = await import('./footprint.server');
    await requireOwnedBlock(context.supabase, context.userId, data.project_id);
    return { footprint: await recogniseFootprint(data.image, data.aspect) };
  });

const points = z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).min(3).max(60);

/** Saves the confirmed outline of a block, or clears it so the block is drawn the standard way again. */
export const saveFootprint = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ project_id: z.string().uuid(), footprint: z.object({ points, aspect: z.number().min(0.2).max(5) }).nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const { requireOwnedBlock, storeFootprint } = await import('./footprint.server');
    const companyId = await requireOwnedBlock(context.supabase, context.userId, data.project_id);
    const footprint = data.footprint ? cleanFootprint(data.footprint) : null;
    if (data.footprint && !footprint) throw new Error('Контур хеле хурд ё нодуруст аст');
    await storeFootprint(context.supabase, companyId, data.project_id, footprint);
    return { ok: true };
  });
