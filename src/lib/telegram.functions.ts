import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { TELEGRAM_ACCESS_ERROR, isTelegramAccessError, telegramErrorMessage } from "@/lib/telegram-errors";
import { canAnnounceSale } from "@/lib/sale-telegram-policy";
import { buildSoldTelegramMessage } from "@/lib/sale-telegram-message";

// Паёмҳо мустақиман ба Telegram Bot API фиристода мешаванд (бо токени боти ширкат),
// то ҳам дар Cloud ва ҳам дар сервери худӣ кор кунанд.
export async function tg(token: string, method: string, body: unknown) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json: any = await res.json().catch(() => null);
  if (!res.ok || !json?.ok) {
    throw new Error(telegramErrorMessage(res.status, json?.description ?? "хато"));
  }
  return json.result;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const formatNumber = (value: unknown, maximumFractionDigits = 2) =>
  new Intl.NumberFormat("ru-RU", { maximumFractionDigits }).format(Number(value) || 0);

const formatSaleDate = (value: string) => {
  const date = new Date(value);
  const day = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Dushanbe", day: "numeric", month: "short", year: "numeric",
  }).format(date);
  const time = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Dushanbe", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(date);
  return `${day}  ${time}`;
};

export async function requireOwner(supabase: any, userId: string) {
  const { data } = await supabase.rpc("has_role", { _user_id: userId, _role: "owner" });
  if (!data) throw new Error("Танҳо соҳиби ширкат");
  const { data: prof } = await supabase.from("profiles").select("company_id").eq("id", userId).maybeSingle();
  if (!prof?.company_id) throw new Error("Ширкат ёфт нашуд");
  return prof.company_id as string;
}

export async function companyName(supabase: any, companyId: string) {
  const { data } = await supabase.from("companies").select("name").eq("id", companyId).maybeSingle();
  return ((data?.name as string | undefined) ?? "").trim();
}

export const getTelegramSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { data } = await (context.supabase as any)
      .from("company_telegram_settings").select("bot_token, chat_id, enabled")
      .eq("company_id", companyId).maybeSingle();
    return {
      companyId,
      companyName: await companyName(context.supabase, companyId),
      hasToken: !!data?.bot_token,
      chatId: (data?.chat_id as string) ?? "",
      enabled: (data?.enabled as boolean) ?? false,
    };
  });

export const saveTelegramSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({
      bot_token: z.string().trim().max(200).optional(),
      chat_id: z.string().trim().max(40),
      enabled: z.boolean(),
    }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const row: any = { company_id: companyId, chat_id: data.chat_id || null, enabled: data.enabled, updated_at: new Date().toISOString() };
    if (data.bot_token) row.bot_token = data.bot_token;
    const { error } = await (context.supabase as any)
      .from("company_telegram_settings").upsert(row, { onConflict: "company_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

async function loadToken(supabase: any, companyId: string) {
  const { data } = await supabase.from("company_telegram_settings")
    .select("bot_token, chat_id").eq("company_id", companyId).maybeSingle();
  if (!data?.bot_token) throw new Error("Аввал токени ботро захира кунед");
  return data as { bot_token: string; chat_id: string | null };
}

// Гурӯҳҳоеро меёбад, ки бот дар онҳо паём гирифтааст.
export const findTelegramChats = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { bot_token } = await loadToken(context.supabase, companyId);
    // Агар webhook гузошта бошад, getUpdates кор намекунад — онро хомӯш мекунем.
    try { await tg(bot_token, "deleteWebhook", { drop_pending_updates: false }); } catch { /* ignore */ }
    const updates: any[] = await tg(bot_token, "getUpdates", {
      limit: 100,
      allowed_updates: ["message", "edited_message", "channel_post", "my_chat_member", "chat_member"],
    });
    const map = new Map<string, string>();
    const migrated = new Set<string>();
    const removed = new Set<string>();
    for (const u of updates) {
      const m = u.message ?? u.edited_message ?? u.channel_post ?? u.my_chat_member ?? u.chat_member;
      const chat = m?.chat;
      if (u.my_chat_member) {
        const status = u.my_chat_member.new_chat_member?.status;
        if (status === "kicked" || status === "left") removed.add(String(chat?.id));
        else removed.delete(String(chat?.id));
      }
      if (m?.migrate_to_chat_id) {
        migrated.add(String(chat?.id));
        map.set(String(m.migrate_to_chat_id), chat?.title ?? String(m.migrate_to_chat_id));
      }
      if (!chat?.id) continue;
      const title = chat.type === "private"
        ? `👤 ${[chat.first_name, chat.last_name].filter(Boolean).join(" ") || chat.username || chat.id}`
        : chat.title ?? String(chat.id);
      map.set(String(chat.id), title);
    }
    for (const id of migrated) map.delete(id);
    for (const id of removed) map.delete(id);
    return [...map].map(([id, title]) => ({ id, title }));
  });

export const sendTelegramTest = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { bot_token, chat_id } = await loadToken(context.supabase, companyId);
    if (!chat_id) throw new Error("Гурӯҳ интихоб нашудааст");
    const name = await companyName(context.supabase, companyId);
    await tg(bot_token, "sendMessage", { chat_id, text: `✅ Бот пайваст шуд${name ? ` — ${name}` : ""}. Паёмҳои фурӯши ин ширкат ба ин гурӯҳ меоянд.` });
    return { ok: true };
  });

export const checkTelegramAccess = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { bot_token, chat_id } = await loadToken(context.supabase, companyId);
    if (!chat_id) throw new Error("Гурӯҳ интихоб нашудааст");
    const bot = await tg(bot_token, "getMe", {});
    const member = await tg(bot_token, "getChatMember", { chat_id, user_id: bot.id });
    if (["left", "kicked"].includes(member.status) ||
      (member.status === "restricted" && !member.can_send_messages)) {
      throw new Error(TELEGRAM_ACCESS_ERROR);
    }
    return { ok: true };
  });

export const getCompanyTelegramSales = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { listCompanyTelegramSales } = await import("./company-telegram-sales.server");
    return {
      companyName: await companyName(context.supabase, companyId),
      sales: await listCompanyTelegramSales(context.supabase, companyId),
    };
  });

// Пас аз фурӯш (ё пеш аз бекоркунӣ) даъват мешавад. Хатогиҳо фурӯшро намешикананд.
export const notifySaleTelegram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sale_id: z.string().uuid(), event: z.enum(["sold", "cancelled"]), force: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    if (data.force) {
      const companyId = await requireOwner(context.supabase, context.userId);
      const { data: sale, error } = await context.supabase.from("sales")
        .select("project_id").eq("id", data.sale_id).maybeSingle();
      if (error) throw new Error(error.message);
      if (!sale) return { ok: false, reason: "no-sale" };
      const { data: project, error: projectError } = await context.supabase.from("projects")
        .select("id").eq("id", sale.project_id).eq("company_id", companyId).maybeSingle();
      if (projectError) throw new Error(projectError.message);
      if (!project) throw new Error("Фурӯш ба ширкати шумо тааллуқ надорад");
    }
    return doNotify(context.supabase, data);
  });

async function doNotify(userSb: any, data: { sale_id: string; event: "sold" | "cancelled"; force?: boolean }) {
    try {
      // RLS: корбар бояд ба ин фурӯш дастрасӣ дошта бошад
      const { data: sale } = await (userSb as any)
        .from("sales").select("id, legacy_contract, created_at, project_id, apartment_id, full_price, paid_amount, remaining_amount, sale_price_per_m2, installment_months, customer:customers(fullname, phone), manager:sales_team_members(fullname)")
        .eq("id", data.sale_id).maybeSingle();
      if (!sale) return { ok: false, reason: "no-sale" };
      // Applies before configuration, deduplication and force retries.
      if (!canAnnounceSale(sale, data.event)) return { ok: false, reason: "legacy-contract" };
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const admin = supabaseAdmin as any;
      const { data: proj } = await admin.from("projects").select("name, company_id, parent_id").eq("id", sale.project_id).maybeSingle();
      if (!proj?.company_id) return { ok: false };
      const { data: cfg } = await admin.from("company_telegram_settings")
        .select("bot_token, chat_id, enabled").eq("company_id", proj.company_id).maybeSingle();
      if (!cfg?.enabled || !cfg.bot_token || !cfg.chat_id) return { ok: false, reason: "disabled" };

      if (data.force) {
        await admin.from("telegram_sale_notifications")
          .upsert({ sale_id: sale.id, event: data.event, company_id: proj.company_id }, { onConflict: "sale_id,event" });
      } else {
        const { error: dupErr } = await admin.from("telegram_sale_notifications")
          .insert({ sale_id: sale.id, event: data.event, company_id: proj.company_id });
        if (dupErr) return { ok: false, reason: "duplicate" };
      }

      const { data: apt } = await admin.from("apartments")
        .select("apartment_number, area, floor:floors(floor_number)").eq("id", sale.apartment_id).maybeSingle();
      const { data: parent } = proj.parent_id
        ? await admin.from("projects").select("name").eq("id", proj.parent_id).maybeSingle()
        : { data: null };
      const { data: payments } = await admin.from("payments")
        .select("amount").eq("sale_id", sale.id).eq("status", "confirmed");
      const confirmedPaid = (payments ?? []).reduce((sum: number, payment: any) => sum + Number(payment.amount || 0), 0);
      const fullPrice = Number(sale.full_price || 0);
      const paid = confirmedPaid || Number(sale.paid_amount || 0);
      const remaining = Math.max(0, fullPrice - paid);
      const paidPercent = fullPrice > 0 ? Math.min(100, Math.round((paid / fullPrice) * 100)) : 0;
      const when = formatSaleDate(data.event === "sold" ? sale.created_at : new Date().toISOString());
      const head = "❌ ФУРӮШ БЕКОР ШУД";
      let text: string;
      if (data.event === "sold") {
        const [{ data: rows }, { data: shares }] = await Promise.all([
          admin.from("partner_distributions").select("director_user_id,percent,amount").eq("sale_id", sale.id).order("created_at", { ascending: true }),
          admin.from("partner_shares").select("director_user_id,note").eq("project_id", sale.project_id),
        ]);
        text = buildSoldTelegramMessage({
          fullname: sale.customer?.fullname ?? "—", phone: sale.customer?.phone, manager: sale.manager?.fullname,
          block: proj.name ?? "", floor: apt?.floor?.floor_number, apartment: String(apt?.apartment_number ?? "—"),
          area: Number(apt?.area || 0), date: sale.created_at, fullPrice, paid,
          pricePerM2: Number(sale.sale_price_per_m2 || 0), months: Number(sale.installment_months || 0),
          allocations: (rows ?? []).map((r: any) => ({ ...r, note: shares?.find((s: any) => s.director_user_id === r.director_user_id)?.note })),
        });
      } else text = [
        `<b>${head}</b>`,
        `Харидор: ${esc(sale.customer?.fullname ?? "-")}`,
        `Тел: ${esc(sale.customer?.phone || "+992")}`,
        "",
        `Менеджер: ${esc(sale.manager?.fullname || "—")}`,
        "",
        `<b>${esc(parent?.name ?? proj.name ?? "")}</b>`,
        `Оплачено ${paidPercent}%`,
        "",
        `<b>${esc(proj.name ?? "Блок")}</b> · кв. ${esc(String(apt?.apartment_number ?? "-"))} · ${formatNumber(apt?.area, 1)} м²`,
        "",
        `Дата продажи  ${when}`,
        "",
        `Цена / Оплачено:  ${formatNumber(fullPrice)} сом. / ${formatNumber(paid)} сом.`,
        "",
        `Цена за 1 м²:  ${formatNumber(sale.sale_price_per_m2)} сом. / м²`,
        "",
        `Остаток:  ${formatNumber(remaining)} сом.`,
        `График (${Number(sale.installment_months || 0)} мес.)`,
      ].join("\n");
      try {
        await tg(cfg.bot_token, "sendMessage", { chat_id: cfg.chat_id, text, parse_mode: "HTML" });
      } catch (err) {
        // Агар фиристода нашавад, қайдро нест мекунем, то баъдтар боз кӯшиш шавад.
        await admin.from("telegram_sale_notifications").delete().eq("sale_id", sale.id).eq("event", data.event);
        throw err;
      }
      return { ok: true };
    } catch (e: any) {
      console.error("telegram notify failed", e?.message);
      return { ok: false, reason: e?.message ?? "error" };
    }
}

// Фурӯшҳои охирин, ки паёмашон нарафтааст, худкор фиристода мешаванд.
export const sendPendingSaleTelegram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    try {
      const since = new Date(Date.now() - 3 * 86400000).toISOString();
      const { data: sales } = await (context.supabase as any)
        .from("sales").select("id").eq("legacy_contract", false).neq("status", "cancelled").gte("created_at", since)
        .order("created_at", { ascending: true }).limit(30);
      const ids = (sales ?? []).map((s: any) => s.id);
      if (!ids.length) return { sent: 0 };
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { data: done } = await (supabaseAdmin as any).from("telegram_sale_notifications")
        .select("sale_id").eq("event", "sold").in("sale_id", ids);
      const doneSet = new Set((done ?? []).map((d: any) => d.sale_id));
      let sent = 0;
      for (const id of ids) {
        if (doneSet.has(id)) continue;
        const r: any = await doNotify(context.supabase, { sale_id: id, event: "sold" });
        if (r?.ok) sent++;
        if (r?.reason === "disabled" || isTelegramAccessError(String(r?.reason ?? ""))) break;
      }
      return { sent };
    } catch (e: any) {
      return { sent: 0, error: e?.message };
    }
  });


