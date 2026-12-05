import { supabase } from "@/integrations/supabase/client";
import { firstAvailableSaleNumber } from "./sale-number-rules";

/**
 * Returns the first free contract number inside a block (project).
 * Guaranteed to return an integer >= 1.
 */
export async function getNextSaleNumber(
  client: any = supabase,
  params: { companyId?: string | null; projectId?: string | null } = {}
): Promise<number> {
    let query = client.from("sales").select("sale_number").neq("status", "cancelled").order("sale_number", { ascending: true });
    // Numbering is per block (project); the company is only a fallback scope.
    if (params.projectId) {
      query = query.eq("project_id", params.projectId);
    } else if (params.companyId) {
      query = query.eq("company_id", params.companyId);
    }
    // Read all pages: a busy number beyond the API row limit must not look free.
    const numbers: number[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await query.range(offset, offset + 999);
      if (error) throw error;
      const rows = data ?? [];
      numbers.push(...rows.map((row: { sale_number: unknown }) => Number(row.sale_number)));
      if (rows.length < 1000) break;
    }
    return firstAvailableSaleNumber(numbers);
}
