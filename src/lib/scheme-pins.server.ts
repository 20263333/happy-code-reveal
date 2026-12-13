import type { SupabaseClient } from "@supabase/supabase-js";

export type SchemePin = { slot: number; x: number; y: number };

// Keep the caller's client (and its RLS) and verify an actual row was saved.
export async function persistSchemePins(
  client: Pick<SupabaseClient, "from">,
  projectId: string,
  pins: SchemePin[],
  companyId?: string,
) {
  let query = client.from("projects").update({ scheme_pins: pins }).eq("id", projectId);
  if (companyId) query = query.eq("company_id", companyId);
  const { data, error } = await query.select("id, scheme_pins").maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Схема сабт нашуд: блок ё иҷозати дастрасӣ ёфт нашуд");
  return { ok: true, pins: data.scheme_pins as SchemePin[] };
}