import { supabase } from "@/integrations/supabase/client";

/**
 * Returns the next sequential contract number (sale_number) for a company or project.
 * Guaranteed to return an integer >= 1.
 */
export async function getNextSaleNumber(
  client: any = supabase,
  params: { companyId?: string | null; projectId?: string | null } = {}
): Promise<number> {
  let max = 0;
  try {
    let query = client.from("sales").select("sale_number").order("sale_number", { ascending: false });
    if (params.companyId) {
      query = query.eq("company_id", params.companyId);
    } else if (params.projectId) {
      query = query.eq("project_id", params.projectId);
    }
    const { data } = await query.limit(1).maybeSingle();
    if (data?.sale_number && Number(data.sale_number) > 0) {
      max = Number(data.sale_number);
    }
  } catch (err) {
    console.warn("Error querying max sale_number:", err);
  }

  if (max > 0) return max + 1;

  // Fallback: if all existing sales had null sale_number, count how many exist so far
  try {
    let countQ = client.from("sales").select("id", { count: "exact", head: true });
    if (params.companyId) {
      countQ = countQ.eq("company_id", params.companyId);
    } else if (params.projectId) {
      countQ = countQ.eq("project_id", params.projectId);
    }
    const { count } = await countQ;
    if (count && count > 0) return count + 1;
  } catch (err) {
    console.warn("Error counting sales for fallback sale_number:", err);
  }

  return 1;
}
