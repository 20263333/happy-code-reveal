type Sale = { apartment_id: string; customer_id: string; status: string };
type Buyer = { id: string; fullname: string | null };

/** Sales arrive newest first; cancelled history never supplies a current buyer. */
export function withKioskBuyers<T extends { id: string }>(apartments: T[], sales: Sale[], buyers: Buyer[]) {
  const names = new Map(buyers.map(buyer => [buyer.id, buyer.fullname]));
  const current = new Map<string, string | null>();
  for (const sale of sales) {
    if (sale.status !== "cancelled" && !current.has(sale.apartment_id)) {
      current.set(sale.apartment_id, names.get(sale.customer_id) ?? null);
    }
  }
  return apartments.map(apartment => ({ ...apartment, customer_name: current.get(apartment.id) ?? null }));
}