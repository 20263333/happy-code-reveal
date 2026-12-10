import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { MARK_KEY } from './wall-marks';

const keys = z.array(z.string().regex(MARK_KEY)).max(5000);

/** Marks walls and poured frame pieces of a block as built, or removes the mark. */
export const markWalls = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ project_id: z.string().uuid(), add: keys, remove: keys }).parse(input))
  .handler(async ({ data, context }) => {
    const { storeWallMarks } = await import('./wall-marks.server');
    await storeWallMarks(context.supabase, data.project_id, data.add, data.remove, new Date().toISOString().slice(0, 10));
    return { ok: true };
  });
