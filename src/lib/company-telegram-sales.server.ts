import { companyProjectIds } from "./sale-telegram-policy";

// Always receive the company resolved from the authenticated owner's profile.
export async function listCompanyTelegramSales(supabase: any, companyId: string) {
  const projects: { id: string; company_id: string | null }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("projects")
      .select("id, company_id").eq("company_id", companyId)
      .order("id", { ascending: true }).range(from, from + 999);
    if (error) throw new Error(error.message);
    projects.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const ids = companyProjectIds(projects, companyId);
  const sales: { id: string }[] = [];
  if (!ids.length) return sales;
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from("sales").select("id")
      .in("project_id", ids).eq("legacy_contract", false).neq("status", "cancelled")
      .order("created_at", { ascending: true }).order("id", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(error.message);
    sales.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  return sales;
}
