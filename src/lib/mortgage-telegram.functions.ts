import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { companyName, requireOwner, tg } from "@/lib/telegram.functions";
import { buildMortgageTelegramMessage, isMortgagePayment } from "@/lib/mortgage-telegram";
import { withDeploymentSchema } from "@/lib/deployment-schema";

export const getMortgageTelegramSettings = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { data, error } = await withDeploymentSchema(context.supabase).from("company_telegram_settings")
      .select("mortgage_bot_token,mortgage_chat_id,mortgage_enabled").eq("company_id", companyId).maybeSingle();
    if (error) throw new Error(error.message);
    return { companyName: await companyName(context.supabase, companyId), hasToken: !!data?.mortgage_bot_token, chatId: data?.mortgage_chat_id ?? "", enabled: data?.mortgage_enabled ?? false };
  });

export const saveMortgageTelegramSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ bot_token: z.string().trim().max(200).optional(), chat_id: z.string().trim().max(40), enabled: z.boolean() }).parse(d))
  .handler(async ({ context, data }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { error } = await withDeploymentSchema(context.supabase).from("company_telegram_settings").upsert({
      company_id: companyId, mortgage_chat_id: data.chat_id || null, mortgage_enabled: data.enabled,
      ...(data.bot_token ? { mortgage_bot_token: data.bot_token } : {}), updated_at: new Date().toISOString(),
    }, { onConflict: "company_id" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const testMortgageTelegram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { data, error } = await withDeploymentSchema(context.supabase).from("company_telegram_settings")
      .select("mortgage_bot_token,mortgage_chat_id").eq("company_id", companyId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!data?.mortgage_bot_token || !data.mortgage_chat_id) throw new Error("Аввал токен ва гурӯҳи боти ипотекаро захира кунед");
    const name = await companyName(context.supabase, companyId);
    await tg(data.mortgage_bot_token, "sendMessage", { chat_id: data.mortgage_chat_id, text: `✅ Боти ипотека пайваст шуд${name ? ` — ${name}` : ""}.` });
    return { ok: true };
  });

// The database queues every confirmed installment, including AI and staff approvals.
// Only an owner may dispatch the company queue containing financial details.
export const sendPendingMortgageTelegram = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const companyId = await requireOwner(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: cfg, error: cfgError } = await admin.from("company_telegram_settings")
      .select("mortgage_bot_token,mortgage_chat_id,mortgage_enabled").eq("company_id", companyId).maybeSingle();
    if (cfgError) throw new Error(cfgError.message);
    if (!cfg?.mortgage_enabled || !cfg.mortgage_bot_token || !cfg.mortgage_chat_id) return { sent: 0, reason: "disabled" };
    const stale = new Date(Date.now() - 5 * 60000).toISOString();
    const { data: pending, error } = await admin.from("telegram_mortgage_notifications").select("payment_id,attempts")
      .eq("company_id", companyId).is("sent_at", null).or(`claimed_at.is.null,claimed_at.lt.${stale}`)
      .order("created_at").limit(10);
    if (error) throw new Error(error.message);
    let sent = 0;
    for (const item of pending ?? []) {
      const { data: claim, error: claimError } = await admin.from("telegram_mortgage_notifications")
        .update({ claimed_at: new Date().toISOString(), attempts: item.attempts + 1 })
        .eq("company_id", companyId).eq("payment_id", item.payment_id).is("sent_at", null)
        .or(`claimed_at.is.null,claimed_at.lt.${stale}`).select("payment_id");
      if (claimError) throw new Error(claimError.message);
      if (!claim?.length) continue;
      try {
        const { data: payment, error: pErr } = await admin.from("payments")
          .select("*,sale:sales(*,customer:customers(fullname,phone),manager:sales_team_members(fullname),apartment:apartments(apartment_number,area,floor:floors(floor_number)),project:projects(name,company_id,parent_id))")
          .eq("id", item.payment_id).single();
        if (pErr) throw new Error(pErr.message);
        const sale = payment.sale;
        if (sale?.project?.company_id !== companyId) throw new Error("Ширкат мувофиқ нест");
        if (!isMortgagePayment(payment.status, Number(sale.installment_months), payment.note)) {
          await admin.from("telegram_mortgage_notifications").delete().eq("payment_id", item.payment_id).eq("company_id", companyId);
          continue;
        }
        const [{ data: rows, error: distError }, { data: shares, error: shareError }, { data: parent, error: parentError }] = await Promise.all([
          admin.from("partner_distributions").select("director_user_id,percent,amount").eq("payment_id", payment.id),
          admin.from("partner_shares").select("director_user_id,note").eq("project_id", sale.project_id),
          sale.project.parent_id ? admin.from("projects").select("name").eq("id", sale.project.parent_id).single() : Promise.resolve({ data: null }),
        ]);
        if (distError || shareError || parentError) throw new Error((distError || shareError || parentError).message);
        if (!sale.exclude_from_distribution && Number(sale.cost_ratio ?? 0) < 1 && (!rows || rows.length === 0)) {
          throw new Error("Тақсимоти пардохт ҳанӯз нест; аввал тақсимотро санҷед");
        }
        const text = buildMortgageTelegramMessage({
          fullname: sale.customer?.fullname ?? "—", phone: sale.customer?.phone, manager: sale.manager?.fullname,
          project: parent?.name ?? sale.project.name, block: sale.project.name,
          apartment: String(sale.apartment?.apartment_number ?? "—"), area: Number(sale.apartment?.area || sale.area_snapshot || 0),
          floor: sale.apartment?.floor?.floor_number,
          fullPrice: Number(sale.full_price), paid: Number(sale.paid_amount), amount: Number(payment.amount),
          pricePerM2: Number(sale.sale_price_per_m2), months: Number(sale.installment_months),
          date: `${payment.payment_date}T${new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dushanbe", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(new Date(payment.created_at))}+05:00`,
          allocations: (rows ?? []).map((row: any) => ({ ...row, note: shares?.find((s: any) => s.director_user_id === row.director_user_id)?.note })),
        });
        await tg(cfg.mortgage_bot_token, "sendMessage", { chat_id: cfg.mortgage_chat_id, text, parse_mode: "HTML" });
        const { error: sentError } = await admin.from("telegram_mortgage_notifications")
          .update({ sent_at: new Date().toISOString(), claimed_at: null, last_error: null }).eq("payment_id", payment.id).eq("company_id", companyId);
        if (sentError) throw new Error(sentError.message);
        sent++;
        await new Promise((resolve) => setTimeout(resolve, 1100));
      } catch (e: unknown) {
        const reason = e instanceof Error ? e.message : "Хато";
        await admin.from("telegram_mortgage_notifications").update({ claimed_at: null, last_error: reason })
          .eq("payment_id", item.payment_id).eq("company_id", companyId);
        return { sent, reason };
      }
    }
    return { sent };
  });
