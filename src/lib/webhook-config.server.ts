/**
 * Танзимоти webhook-и «Шарики фурӯш».
 * Тартиб: ENV → platform_settings. Суроға пешфарз дорад, калид — не:
 * калиди муштарак ҳеҷ гоҳ дар код навишта намешавад, то касе онро аз код гирифта натавонад.
 */
export type SalesPartnerWebhookConfig = { url: string | null; secret: string | null };

/** Суроғаи пешфарз. Калид танҳо аз танзимоти сервер ё Super Admin меояд. */
export const DEFAULT_SALES_PARTNER_WEBHOOK_URL =
  "https://fz.binosoz.tj/api/public/platform-sales-webhook";

let cache: { at: number; value: SalesPartnerWebhookConfig } | null = null;
const TTL = 30_000;

export function clearSalesPartnerWebhookCache() {
  cache = null;
}

export async function getSalesPartnerWebhookConfig(): Promise<SalesPartnerWebhookConfig> {
  const envUrl = process.env["SALES_PARTNER_WEBHOOK_URL"] || null;
  const envSecret = process.env["SALES_PARTNER_WEBHOOK_SECRET"] || null;
  if (envUrl && envSecret) return { url: envUrl, secret: envSecret };

  if (cache && Date.now() - cache.at < TTL) return cache.value;

  let dbUrl: string | null = null;
  let dbSecret: string | null = null;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data } = await (supabaseAdmin as any)
      .from("platform_settings")
      .select("value")
      .eq("key", "sales_partner_webhook")
      .maybeSingle();
    const v = (data?.value ?? {}) as { url?: string; secret?: string };
    dbUrl = v.url ? String(v.url).trim() : null;
    dbSecret = v.secret ? String(v.secret).trim() : null;
  } catch (e: any) {
    console.error("[webhook-config] read failed", e?.message);
  }

  const value: SalesPartnerWebhookConfig = {
    url: envUrl || dbUrl || DEFAULT_SALES_PARTNER_WEBHOOK_URL,
    secret: envSecret || dbSecret || null,
  };
  cache = { at: Date.now(), value };
  return value;
}
