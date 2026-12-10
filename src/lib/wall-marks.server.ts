import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import { applyWallMarks, cleanWallMarks } from './wall-marks';

/** Saves hand-made wall marks through the caller's own access, so only someone who may already change the block can mark its walls. */
export async function storeWallMarks(client: SupabaseClient<Database>, projectId: string, add: string[], remove: string[], today: string): Promise<void> {
  const project = await client.from('projects').select('id,wall_marks').eq('id', projectId).maybeSingle();
  if (project.error || !project.data) throw new Error('Блок ёфт нашуд');
  const next = applyWallMarks(cleanWallMarks(project.data.wall_marks), add, remove, today);
  if (Object.keys(next).length > 20000) throw new Error('Шумораи деворҳо аз ҳад зиёд аст');
  const saved = await client.from('projects').update({ wall_marks: next }).eq('id', projectId).select('id');
  if (saved.error || !saved.data?.length) throw new Error('Танҳо соҳиби ширкат метавонад деворҳоро қайд кунад');
}
