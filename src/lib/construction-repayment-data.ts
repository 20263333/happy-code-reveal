import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { ProjectRow, StageRow, ExpenseRow } from './construction-repayment';
import { cleanBlockPosition, cleanFootprint, type BlockPosition, type Footprint } from './footprint';
import { cleanWallMarks, type WallMarks } from './wall-marks';

// Read complete datasets without relying on VPS relationship metadata.
export async function pages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
  const result: T[] = [];
  for (let from = 0; ; from += 500) {
    const { data, error } = await read(from, from + 499);
    if (error) throw error;
    const rows = data ?? []; result.push(...rows);
    if (rows.length < 500) return result;
  }
}
export function useWorkProjects(companyId: string | null) {
  return useQuery({ queryKey: ['work-projects', companyId], enabled: !!companyId, queryFn: async (): Promise<ProjectRow[]> => {
    if (!companyId) return [];
    return pages((from, to) => supabase.from('projects').select('id, name, parent_id').eq('company_id', companyId).order('id').range(from, to));
  }});
}
export function useConstructionRows(companyId: string | null, projects: ProjectRow[]) {
  return useQuery({ queryKey: ['construction-overview', companyId, projects.map(p => p.id)], enabled: !!companyId && projects.length > 0, queryFn: async () => {
    const stages: StageRow[] = [];
    const updates: { id: string; project_id: string; stage_id: string; progress: number; note: string | null; created_at: string }[] = [];
    for (let offset = 0; offset < projects.length; offset += 50) {
      const ids = projects.slice(offset, offset + 50).map(p => p.id);
      const [s, u] = await Promise.all([
        pages<StageRow>((from, to) => supabase.from('project_stages').select('id, project_id, name, progress, weight, status, start_date, end_date, sort_order').in('project_id', ids).order('sort_order').order('id').range(from, to)),
        pages<typeof updates[number]>((from, to) => supabase.from('stage_updates').select('id, project_id, stage_id, progress, note, created_at').in('project_id', ids).order('id').range(from, to)),
      ]);
      stages.push(...s); updates.push(...u);
    }
    return { stages, updates: updates.sort((a, b) => b.created_at.localeCompare(a.created_at)) };
  }});
}
/** Each read degrades on its own: a failed one is null, so the block cards still show without the picture or the money. */
export async function soft<T>(name: string, read: () => Promise<T>): Promise<T | null> {
  try { return await read(); } catch (error) { console.warn(`[construction] ${name} unavailable`, error instanceof Error ? error.message : ''); return null; }
}
export type StockRow = { id: string; name: string; unit: string; quantity: number; unit_price: number };
export function useConstructionSite(companyId: string | null, projects: ProjectRow[], withMoney: boolean) {
  return useQuery({ queryKey: ['construction-site', companyId, projects.map(p => p.id), withMoney], enabled: !!companyId && projects.length > 0, queryFn: async () => {
    const chunks: string[][] = [];
    for (let offset = 0; offset < projects.length; offset += 50) chunks.push(projects.slice(offset, offset + 50).map(p => p.id));
    const floors = await soft('floors', async () => {
      const count: Record<string, number> = {};
      for (const ids of chunks) for (const row of await pages<{ project_id: string }>((from, to) => supabase.from('floors').select('id, project_id').in('project_id', ids).order('id').range(from, to))) count[row.project_id] = (count[row.project_id] ?? 0) + 1;
      return count;
    });
    const schemes = await soft('outlines', async () => {
      const outlines: Record<string, Footprint> = {};
      const placements: Record<string, BlockPosition> = {};
      for (const ids of chunks) for (const row of await pages<{ id: string; footprint: unknown }>((from, to) => supabase.from('projects').select('id, footprint').in('id', ids).order('id').range(from, to))) {
        const outline = cleanFootprint(row.footprint);
        const position = cleanBlockPosition(row.footprint);
        if (outline) outlines[row.id] = outline;
        if (position) placements[row.id] = position;
      }
      return { outlines, placements };
    });
    // Read apart from the outlines, so a server without this column still shows the picture.
    const marks = await soft('wall marks', async () => {
      const found: Record<string, WallMarks> = {};
      for (const ids of chunks) for (const row of await pages<{ id: string; wall_marks: unknown }>((from, to) => supabase.from('projects').select('id, wall_marks').in('id', ids).order('id').range(from, to))) { const own = cleanWallMarks(row.wall_marks); if (own) found[row.id] = own; }
      return found;
    });
    const expenses = !withMoney ? null : await soft('expenses', async () => {
      const rows: ExpenseRow[] = [];
      for (const ids of chunks) rows.push(...await pages<ExpenseRow>((from, to) => supabase.from('expenses').select('id, project_id, category, amount').in('project_id', ids).order('id').range(from, to)));
      return rows;
    });
    const stock = !withMoney || !companyId ? null : await soft('stock', () => pages<StockRow>((from, to) => supabase.from('warehouse_items').select('id, name, unit, quantity, unit_price').eq('company_id', companyId).order('id').range(from, to)));
    return { floors, outlines: schemes?.outlines ?? null, placements: schemes?.placements ?? null, marks, expenses, stock };
  }});
}
