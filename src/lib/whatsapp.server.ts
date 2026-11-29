// Wappi.pro ↔ CRM integration core (server-only).
// Handles: webhook auth, payload normalization, contact/chat/message upsert,
// outgoing send through Wappi API, delivery-status updates and logging.

import { receiveWappiDelivery } from "./wappi-inbox.server";
export { normalizePhone } from "./wappi-events";

import type { SupabaseClient } from "@supabase/supabase-js";

type Admin = SupabaseClient<any, any, any>;

const WAPPI_BASE = "https://wappi.pro";

/** Гирифтани WAPPI_API_TOKEN аз env ё аз ҷадвали whatsapp_accounts (агар корбар онро дар саҳифа ворид карда бошад). */
export async function getWappiApiToken(profileId?: string | null): Promise<string | null> {
  const fromEnv = process.env["WAPPI_API_TOKEN"]?.trim();
  if (fromEnv) return fromEnv;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    let query = (supabaseAdmin as any).from("whatsapp_accounts").select("api_token").eq("enabled", true);
    if (profileId?.trim()) {
      query = query.or(`profile_id.eq.${profileId.trim()},profile_id.eq.${profileId.trim().toLowerCase()}`);
    }
    const { data } = await query.order("updated_at", { ascending: false }).limit(1).maybeSingle();
    return data?.api_token?.trim() || null;
  } catch {
    return null;
  }
}

/** Расми профилро боргирӣ карда, ба data-URL табдил медиҳад (линкҳои Wappi мунқазӣ мешаванд). */
export async function cacheAvatar(url: string | null | undefined): Promise<string | null> {
  const src = String(url ?? "");
  if (!src) return null;
  if (src.startsWith("data:")) return src;
  try {
    const token = await getWappiApiToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = token;
    const res = await fetch(src, { headers });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    if (!buf.length || buf.length > 300_000) return null;
    let bin = "";
    for (let i = 0; i < buf.length; i++) bin += String.fromCharCode((buf[i] ?? 0));
    const type = res.headers.get("content-type") ?? "image/jpeg";
    if (!type.startsWith("image/")) return null;
    return `data:${type};base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

/** Линки нави акси профилро аз Wappi мегирад (профил бояд authorized бошад). */
export async function fetchWappiAvatar(
  profileId: string,
  phone: string | null | undefined,
): Promise<string | null> {
  const ph = String(phone ?? "").replace(/\D/g, "");
  if (!profileId || !ph) return null;
  try {
    const token = await getWappiApiToken(profileId);
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = token;
    const res = await fetch(
      `${WAPPI_BASE}/api/sync/contact/get?profile_id=${encodeURIComponent(profileId)}&recipient=${ph}`,
      { headers },
    );
    if (!res.ok) return null;
    const j: any = await res.json().catch(() => null);
    const c = j?.contact ?? j?.data ?? j ?? {};
    return (
      c.avatar ?? c.avatarUrl ?? c.avatar_url ?? c.img ?? c.image ?? c.profile_pic ?? null
    );
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------ utils */

export async function logWa(
  admin: Admin,
  entry: {
    company_id?: string | null;
    event?: string;
    level?: "info" | "warn" | "error";
    message: string;
    detail?: unknown;
  },
) {
  const line = `[wappi] ${entry.level ?? "info"} ${entry.event ?? "-"} ${entry.message ?? ""}`;
  if (entry.level === "error") console.error(line);
  else console.log(line);
  try {
    await admin.from("whatsapp_webhook_logs").insert({
      company_id: entry.company_id ?? null,
      event: entry.event ?? null,
      level: entry.level ?? "info",
      message: entry.message ?? null,
      detail: (entry.detail ?? null) as any,
    });
  } catch {
    /* logging must never break the webhook */
  }
}

/* ------------------------------------------------------------------- auth */

/** Wappi sends the configured webhook token in the `Authorization` header
 *  (raw value, sometimes as `Bearer <token>`). We also accept common aliases. */
export function checkWebhookAuth(request: Request): { ok: boolean; reason?: string } {
  const expected = process.env["WAPPI_WEBHOOK_AUTH_TOKEN"];

  const candidates = [
    request.headers.get("authorization"),
    request.headers.get("x-wappi-token"),
    request.headers.get("x-webhook-token"),
    request.headers.get("x-api-key"),
    new URL(request.url).searchParams.get("token"),
  ]
    .filter(Boolean)
    .map((v) => String(v).replace(/^Bearer\s+/i, "").trim());

  // 1. Агар дар сервер WAPPI_WEBHOOK_AUTH_TOKEN гузошта шуда бошад ва дархост токени дуруст фиристад:
  if (expected && candidates.some((c) => c === expected.trim())) {
    return { ok: true };
  }

  // 2. Агар дархост токен фиристад, вале он ба токени сервер мувофиқ набошад:
  if (expected && candidates.length > 0 && !candidates.some((c) => c === expected.trim())) {
    return { ok: false, reason: "invalid_token" };
  }

  // 3. Агар дар Wappi «Использовать авторизацию для webhook» фаъол набошад (реҷаи стандартӣ):
  // Дархост қабул мешавад, ва амнияти он тавассути тасдиқи profile_id дар пойгоҳи додаҳо таъмин мегардад.
  return { ok: true };
}

/* -------------------------------------------------------- payload parsing */

export { parseWappiEvent } from "./wappi-events";

/* --------------------------------------------------------- resolve tenant */

export async function resolveCompany(
  admin: Admin,
  profileId: string | null,
): Promise<{ companyId: string | null; profileId: string | null }> {
  const query = admin.from("whatsapp_accounts").select("company_id, profile_id").eq("enabled", true);
  const { data: accounts, error } = await (profileId ? query.eq("profile_id", profileId) : query).limit(2);
  if (error) throw new Error("Профили WhatsApp хонда нашуд");
  const account = accounts?.length === 1 ? accounts[0] : null;
  if (account) return { companyId: account.company_id, profileId: account.profile_id };
  return { companyId: null, profileId };
}

/* -------------------------------------------------------- webhook handler */

export async function handleWappiWebhook(payload: unknown) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return receiveWappiDelivery(supabaseAdmin as unknown as Admin, payload);
}

/* ------------------------------------------------------------ outgoing API */

// Voice (PTT) ё дигар аудио тавассути Wappi: url бояд линки мустақими файли аудио бошад.
export async function wappiSendVoice(
  profileId: string,
  recipient: string,
  audioUrl: string,
): Promise<{ ok: true; messageId: string | null; raw: any } | { ok: false; error: string }> {
  const token = await getWappiApiToken(profileId);
  if (!token) return { ok: false, error: "WAPPI_API_TOKEN ёфт нашуд. Токенро дар танзимоти Wappi ворид кунед." };

  const tryEndpoint = async (path: string, body: Record<string, string>) => {
    const res = await fetch(
      `${WAPPI_BASE}${path}?profile_id=${encodeURIComponent(profileId)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: token },
        body: JSON.stringify(body),
      },
    );
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* non-json */
    }
    return { ok: res.ok, status: res.status, json, text };
  };

  const bad = (r: { ok: boolean; json: any }) => !r.ok || r.json?.status === "error";

  try {
    let out = await tryEndpoint("/api/sync/message/voice/send", {
      recipient,
      b64_file: audioUrl,
    });
    if (bad(out))
      out = await tryEndpoint("/api/sync/message/voice/send", {
        recipient,
        url: audioUrl,
      });
    if (bad(out))
      out = await tryEndpoint("/api/sync/message/document/send", {
        recipient,
        b64_file: audioUrl,
        file_name: "voice.ogg",
      });
    if (bad(out))
      out = await tryEndpoint("/api/sync/message/document/send", {
        recipient,
        url: audioUrl,
        file_name: "voice.ogg",
      });
    if (bad(out)) {
      console.error("[wappi] voice send failed", out.text.slice(0, 500));
      return { ok: false, error: out.json?.detail ?? out.json?.message ?? out.text.slice(0, 300) };
    }
    const messageId =
      out.json?.message_id ?? out.json?.task_id ?? out.json?.id ?? out.json?.data?.id ?? null;
    return { ok: true, messageId: messageId ? String(messageId) : null, raw: out.json ?? out.text };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "network error" };
  }
}

export async function wappiSendText(
  profileId: string,
  recipient: string,
  body: string,
): Promise<{ ok: true; messageId: string | null; raw: any } | { ok: false; error: string }> {
  const token = await getWappiApiToken(profileId);
  if (!token) return { ok: false, error: "WAPPI_API_TOKEN ёфт нашуд. Токенро дар танзимоти Wappi ворид кунед." };

  try {
    const res = await fetch(
      `${WAPPI_BASE}/api/sync/message/send?profile_id=${encodeURIComponent(profileId)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json", Authorization: token },
        body: JSON.stringify({ recipient, body }),
      },
    );
    const text = await res.text();
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* non-json */
    }
    if (!res.ok || json?.status === "error") {
      return { ok: false, error: json?.detail ?? json?.message ?? text.slice(0, 300) };
    }
    const messageId =
      json?.message_id ?? json?.task_id ?? json?.id ?? json?.data?.id ?? null;
    return { ok: true, messageId: messageId ? String(messageId) : null, raw: json ?? text };
  } catch (e: any) {
    return { ok: false, error: e?.message ?? "network error" };
  }
}
