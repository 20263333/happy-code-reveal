import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

import type { SmsResult } from "./sms-core.server";

// Як СМС ба рақами додашуда мефиристад. Аз танзимоти OSON SMS-и ширкати корбар истифода мебарад.
export const sendSms = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        phone: z.string().min(3).max(40),
        message: z.string().min(1).max(900),
        project_id: z.string().uuid().optional(),
      })
      .parse(d),
  )
  .handler(async ({ data, context }): Promise<SmsResult> => {
    const { userId } = context;
    const { data: prof } = await context.supabase.from("profiles").select("company_id").eq("id", userId).maybeSingle();
    const companyId = prof?.company_id;
    if (!companyId) return { ok: false, error: "Ширкат ёфт нашуд" };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Аввал танзимоти лоиҳа, агар набошад — танзимоти умумии ширкат
    const { data: rows } = await admin
      .from("company_sms_settings")
      .select("*")
      .eq("company_id", companyId);
    const list = (rows as any[]) ?? [];
    // Агар лоиҳа блок (подпроект) бошад, танзимоти лоиҳаи асосӣ (parent) гирифта мешавад
    let pid = data.project_id ?? null;
    if (pid && !list.some((r) => r.project_id === pid)) {
      const { data: proj } = await admin
        .from("projects")
        .select("parent_id")
        .eq("id", pid)
        .eq("company_id", companyId)
        .maybeSingle();
      if (proj?.parent_id) pid = proj.parent_id;
    }
    const cfg =
      (pid ? list.find((r) => r.project_id === pid) : null) ??
      list.find((r) => !r.project_id) ??
      null;


    if (!cfg || !cfg.enabled)
      return { ok: false, error: "СМС фаъол нест. Танзимоти OSON SMS-ро пур кунед." };
    if (!cfg.login || !cfg.token || !cfg.sender)
      return { ok: false, error: "Маълумоти OSON SMS пурра нест (login / token / sender)." };

    const { normalizePhone, sendArchivedSms } = await import("./sms-core.server");
    const phone = normalizePhone(data.phone);
    if (!phone) return { ok: false, error: "Рақами телефон нодуруст аст" };

    // Only the company owner may text any number (for example a test message). Everyone else
    // may text only a number recorded on one of the company's own customers.
    const { isCompanyOwner, isPlatformAdmin } = await import("./account-guard.server");
    if (!(await isCompanyOwner(admin, userId, companyId)) && !(await isPlatformAdmin(admin, userId))) {
      const tail = phone.slice(-9);
      const { data: matches } = await admin
        .from("customers")
        .select("phone")
        .eq("company_id", companyId)
        .ilike("phone", `%${tail.split("").join("%")}%`)
        .limit(200);
      const known = ((matches ?? []) as { phone: string | null }[])
        .some((row) => (row.phone ?? "").replace(/\D/g, "").slice(-9) === tail);
      if (!known) return { ok: false, error: "СМС танҳо ба рақами муштарии ширкат фиристода мешавад" };
    }

    return sendArchivedSms(
      admin,
      { login: cfg.login, token: cfg.token, sender: cfg.sender, hashSecret: cfg.hash_secret },
      phone,
      data.message,
      { company_id: companyId, stage: "manual" },
    );
  });

// Тасдиқи пардохт: барои графикҳои `paid` СМС мефиристад (агар қаблан фиристода нашуда бошад).
export const sendPaidConfirmation = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ sale_id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    // Verify the caller belongs to the same company as the sale — otherwise
    // any authenticated user could burn another company's SMS credits.
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: sale } = await admin
      .from("sales")
      .select("customer_id")
      .eq("id", data.sale_id)
      .maybeSingle();
    if (!sale?.customer_id) throw new Error("Фурӯш ёфт нашуд");
    const { data: cust } = await admin
      .from("customers")
      .select("company_id")
      .eq("id", sale.customer_id)
      .maybeSingle();
    const saleCompanyId: string | null = cust?.company_id ?? null;
    if (!saleCompanyId) throw new Error("Ширкати фурӯш номаълум");

    const { data: pa } = await admin
      .from("platform_admins").select("user_id").eq("user_id", context.userId).maybeSingle();
    const isPlatformAdmin = !!pa;
    if (!isPlatformAdmin) {
      const { data: prof } = await admin
        .from("profiles").select("company_id").eq("id", context.userId).maybeSingle();
      const { data: owned } = await admin
        .from("companies").select("id").eq("owner_user_id", context.userId).maybeSingle();
      const callerCompanyId: string | null = prof?.company_id ?? owned?.id ?? null;
      if (callerCompanyId !== saleCompanyId) throw new Error("Дастрасӣ нест");
    }

    const { sendPaidConfirmationForSale } = await import("@/lib/sms-core.server");
    return sendPaidConfirmationForSale(data.sale_id);
  });
