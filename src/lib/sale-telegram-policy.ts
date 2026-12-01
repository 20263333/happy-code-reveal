// Fail closed if an older server omitted the legacy-contract flag.
export function canAnnounceSale(sale: { legacy_contract?: boolean | null }, event: "sold" | "cancelled") {
  return event !== "sold" || sale.legacy_contract === false;
}

// The bulk resend covers every project of the signed-in company, whatever it is named.
export function companyProjectIds(
  projects: { id: string; company_id?: string | null }[],
  companyId: string | null | undefined,
) {
  if (!companyId) return [];
  return projects.filter((p) => p.company_id === companyId).map((p) => p.id);
}
