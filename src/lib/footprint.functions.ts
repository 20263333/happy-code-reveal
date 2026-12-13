import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { cleanFootprintDocument, MAX_BLOCK_OFFSET, MAX_FOOTPRINT_WALLS } from './footprint';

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

const point = z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]);
const points = z.array(point).max(60);
const walls = z.array(z.object({ a: point, b: point, exterior: z.boolean() })).max(MAX_FOOTPRINT_WALLS);
const position = z.object({ x: z.number().min(-MAX_BLOCK_OFFSET).max(MAX_BLOCK_OFFSET), z: z.number().min(-MAX_BLOCK_OFFSET).max(MAX_BLOCK_OFFSET), angle: z.number().min(-180).max(180).optional() });

/** Saves the confirmed outline and individual walls of a block, or clears them so the block is drawn the standard way again. */
export const saveFootprint = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ project_id: z.string().uuid(), footprint: z.object({ points, walls, aspect: z.number().min(0.2).max(5), position: position.optional() }).nullable() }).parse(input))
  .handler(async ({ data, context }) => {
    const { requireOwnedBlock, storeFootprint } = await import('./footprint.server');
    const companyId = await requireOwnedBlock(context.supabase, context.userId, data.project_id);
    const footprint = data.footprint ? cleanFootprintDocument(data.footprint) : null;
    if (data.footprint && !footprint) throw new Error('Контур хеле хурд ё нодуруст аст');
    await storeFootprint(context.supabase, companyId, data.project_id, footprint);
    return { ok: true };
  });
