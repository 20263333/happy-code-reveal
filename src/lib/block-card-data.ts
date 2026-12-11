import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { pages, soft } from './construction-repayment-data';
import type { StageRow } from './construction-repayment';
import { cleanBlockPosition, cleanFootprint } from './footprint';
import { cleanWallMarks } from './wall-marks';
import type { CardExpense, StagePlan, StageSpend } from './block-card';

export type CardFloor = { id: string; floor_number: number };
export type CardUpdate = { id: string; stage_id: string; progress: number; note: string | null; created_at: string };
export type CardMaterial = { id: string; name: string; unit: string; quantity: number; unit_price: number };
export type CardWage = { id: string; worker_id: string; period_from: string; period_to: string; days_worked: number; total_amount: number; paid_amount: number; status: string; worker: string | null };

/** Everything one block card shows. The block and its stages must load; every other read degrades to null on its own, and money is read only for people who may open expenses. */
export function useBlockCard(blockId: string, companyId: string | null, withMoney: boolean) {
  return useQuery({ queryKey: ['block-card', blockId, companyId, withMoney], enabled: !!companyId, queryFn: async () => {
    if (!companyId) return null;
    const found = await supabase.from('projects').select('id, name, parent_id').eq('id', blockId).eq('company_id', companyId).maybeSingle();
    if (found.error) throw found.error;
    if (!found.data) return null;
    const stages = await pages<StageRow>((from, to) => supabase.from('project_stages').select('id, project_id, name, progress, weight, status, start_date, end_date, sort_order').eq('project_id', blockId).order('sort_order').order('id').range(from, to));
    const [floors, units, updates, scheme, marks] = await Promise.all([
      soft('floors', () => pages<CardFloor>((from, to) => supabase.from('floors').select('id, floor_number').eq('project_id', blockId).order('floor_number').order('id').range(from, to))),
      soft('apartments', async () => { const { count, error } = await supabase.from('apartments').select('id', { count: 'exact', head: true }).eq('project_id', blockId); if (error) throw error; return count ?? 0; }),
      soft('stage history', () => pages<CardUpdate>((from, to) => supabase.from('stage_updates').select('id, stage_id, progress, note, created_at').eq('project_id', blockId).order('id').range(from, to))),
      soft('outline', async () => { const { data, error } = await supabase.from('projects').select('id, footprint').eq('id', blockId).maybeSingle(); if (error) throw error; return { outline: cleanFootprint(data?.footprint), position: cleanBlockPosition(data?.footprint) }; }),
      soft('wall marks', async () => { const { data, error } = await supabase.from('projects').select('id, wall_marks').eq('id', blockId).maybeSingle(); if (error) throw error; return cleanWallMarks(data?.wall_marks) ?? {}; }),
    ]);
    const [expenses, materials, wages] = !withMoney ? [null, null, null] : await Promise.all([
      soft('expenses', () => pages<CardExpense & { id: string }>((from, to) => supabase.from('expenses').select('id, category, amount, floor_id').eq('project_id', blockId).order('id').range(from, to))),
      soft('materials', () => pages<CardMaterial>((from, to) => supabase.from('materials').select('id, name, unit, quantity, unit_price').eq('project_id', blockId).order('name').order('id').range(from, to))),
      soft('wages', async (): Promise<CardWage[]> => {
        const rows = await pages<Omit<CardWage, 'worker'>>((from, to) => supabase.from('worker_payments').select('id, worker_id, period_from, period_to, days_worked, total_amount, paid_amount, status').eq('company_id', companyId).eq('project_id', blockId).order('period_from', { ascending: false }).order('id').range(from, to));
        const ids = Array.from(new Set(rows.map(row => row.worker_id)));
        const names = new Map<string, string>();
        // Names are a separate read, so a server without relationship metadata still lists the payments.
        for (let offset = 0; offset < ids.length; offset += 100) { const { data } = await supabase.from('workers').select('id, fullname').in('id', ids.slice(offset, offset + 100)); for (const worker of data ?? []) names.set(worker.id, worker.fullname); }
        return rows.map(row => ({ ...row, worker: names.get(row.worker_id) ?? null }));
      }),
    ]);
    // Plan and per-stage spending use columns an older server may lack, so they are read apart from the stages and expenses themselves.
    const [plans, stageSpend] = !withMoney ? [null, null] : await Promise.all([
      soft('stage plans', () => pages<StagePlan>((from, to) => supabase.from('project_stages').select('id, budget').eq('project_id', blockId).order('id').range(from, to))),
      soft('stage spending', () => pages<StageSpend & { id: string }>((from, to) => supabase.from('expenses').select('id, stage_id, amount').eq('project_id', blockId).order('id').range(from, to))),
    ]);
    return { plans, stageSpend, block: found.data, stages, floors, units, updates: updates?.sort((a, b) => b.created_at.localeCompare(a.created_at)) ?? null, outline: scheme?.outline ?? null, position: scheme?.position ?? null, marks, expenses, materials, wages };
  }});
}

