import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/integrations/supabase/types';
import type { DashboardStats } from './dashboard.functions';
import { mapLimited, monthlyCashflow, weightedProgress, type BlockMonitoringData } from './block-monitoring';

export async function loadBlockMonitoring(client: SupabaseClient<Database>, userId: string, input: { project_ids?: string[] | null; year: number }): Promise<BlockMonitoringData> {
  const [profile, owned] = await Promise.all([
    client.from('profiles').select('company_id').eq('id', userId).maybeSingle(),
    client.from('companies').select('id').eq('owner_user_id', userId).maybeSingle(),
  ]);
  if (profile.error || owned.error) throw new Error('Маълумоти ширкат бор нашуд.');
  const companyId = profile.data?.company_id ?? owned.data?.id;
  if (!companyId) throw new Error('Ширкат муайян нашуд.');
  const projects = await client.from('projects').select('id,name,parent_id,company_id').eq('company_id', companyId).order('name');
  if (projects.error) throw new Error('Рӯйхати блокҳо бор нашуд.');
  const scoped = (projects.data ?? []).filter(p => p.company_id === companyId);
  const rootsWithBlocks = new Set(scoped.flatMap(p => p.parent_id ? [p.parent_id] : []));
  const blocks = scoped.filter(p => (p.parent_id || !rootsWithBlocks.has(p.id)) && (!input.project_ids || input.project_ids.includes(p.id)));
  if (!blocks.length) return { blocks: [], months: [] };
  const ids = blocks.map(p => p.id);
  const stages = await client.from('project_stages').select('project_id,name,progress,weight').eq('company_id', companyId).in('project_id', ids).order('sort_order');
  const readStats = async (projectIds: string[], from?: string, to?: string) => {
    const result = await client.rpc('dashboard_company_stats', {
      _project_ids: projectIds,
      ...(from ? { _from_date: from } : {}),
      ...(to ? { _to_date: to } : {}),
    });
    if (result.error || !result.data) return null;
    return result.data as unknown as DashboardStats;
  };
  const [rows, months] = await Promise.all([
    mapLimited(blocks, 3, async block => {
      const blockStages = stages.error ? null : (stages.data ?? []).filter(s => s.project_id === block.id);
      return { id: block.id, name: block.name, parent_id: block.parent_id, stats: await readStats([block.id]), stages: blockStages, progress: blockStages ? weightedProgress(blockStages) : null };
    }),
    mapLimited(Array.from({ length: 12 }, (_, i) => i + 1), 3, async month => {
      const prefix = `${input.year}-${String(month).padStart(2, '0')}`;
      const last = new Date(Date.UTC(input.year, month, 0)).getUTCDate();
      const stats = await readStats(ids, `${prefix}-01`, `${prefix}-${last}`);
      return stats ? monthlyCashflow(month, stats) : null;
    }),
  ]);
  return { blocks: rows, months: months.every(m => m !== null) ? months.filter(m => m !== null) : null };
}
