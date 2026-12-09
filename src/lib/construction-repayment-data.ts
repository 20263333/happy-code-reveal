import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { ProjectRow, StageRow, SaleRow, ScheduleRow } from './construction-repayment';

// Read complete datasets without relying on VPS relationship metadata.
async function pages<T>(read: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>): Promise<T[]> {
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
        pages<StageRow>((from, to) => supabase.from('project_stages').select('id, project_id, name, progress, weight, status, start_date, end_date').in('project_id', ids).order('id').range(from, to)),
        pages<typeof updates[number]>((from, to) => supabase.from('stage_updates').select('id, project_id, stage_id, progress, note, created_at').in('project_id', ids).order('id').range(from, to)),
      ]);
      stages.push(...s); updates.push(...u);
    }
    return { stages, updates: updates.sort((a, b) => b.created_at.localeCompare(a.created_at)) };
  }});
}
export function useRepaymentRows(companyId: string | null) {
  return useQuery({ queryKey: ['repayment-ledger', companyId], enabled: !!companyId, queryFn: async () => {
    if (!companyId) return { sales: [], schedules: [], customers: [], apartments: [] };
    const [sales, customers] = await Promise.all([
      pages<SaleRow>((from, to) => supabase.from('sales').select('id, project_id, customer_id, apartment_id, sale_number, status, full_price, paid_amount').eq('company_id', companyId).neq('status', 'cancelled').order('id').range(from, to)),
      pages<{ id: string; fullname: string; phone: string | null }>((from, to) => supabase.from('customers').select('id, fullname, phone').eq('company_id', companyId).order('id').range(from, to)),
    ]);
    const apartments: { id: string; apartment_number: string }[] = [];
    const apartmentIds = [...new Set(sales.map(s => s.apartment_id).filter(Boolean))];
    for (let offset = 0; offset < apartmentIds.length; offset += 50) {
      apartments.push(...await pages<typeof apartments[number]>((from, to) => supabase.from('apartments').select('id, apartment_number').in('id', apartmentIds.slice(offset, offset + 50)).order('id').range(from, to)));
    }
    const schedules: ScheduleRow[] = [];
    for (let offset = 0; offset < sales.length; offset += 50) {
      schedules.push(...await pages<ScheduleRow>((from, to) => supabase.from('payment_schedule').select('id, sale_id, due_date, amount, paid_amount, status').in('sale_id', sales.slice(offset, offset + 50).map(s => s.id)).order('id').range(from, to)));
    }
    return { sales, schedules, customers, apartments };
  }});
}
