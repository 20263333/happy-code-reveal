import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function getCallerCompany(supabase: any, userId: string): Promise<string> {
  const { data: owned } = await supabase.from("companies").select("id").eq("owner_user_id", userId).maybeSingle();
  if (owned?.id) return owned.id as string;
  const { data: prof } = await supabase.from("profiles").select("company_id").eq("id", userId).maybeSingle();
  if (!prof?.company_id) throw new Error("Ширкат ёфт нашуд");
  return prof.company_id as string;
}

/** Managing managers and handing out leads is the company owner's job; the company comes from the caller's own records. */
async function requireOwnerCompany(supabase: any, userId: string): Promise<string> {
  const companyId = await getCallerCompany(supabase, userId);
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { assertCompanyOwner } = await import("./account-guard.server");
  await assertCompanyOwner(supabaseAdmin, userId, companyId, "Танҳо соҳиби ширкат метавонад менеҷеронро идора кунад");
  return companyId;
}

/** Рӯйхати ҳамаи менеҷерони ширкат бо шумораи лидҳои вобасташуда */
export const listCrmManagers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const companyId = await getCallerCompany(supabase, userId);

    const { data: members, error } = await supabase
      .from("sales_team_members")
      .select("id, fullname, email, phone, kind, percent, is_active, user_id, created_at")
      .eq("company_id", companyId)
      .order("created_at", { ascending: true });

    if (error) throw new Error(error.message);

    // Шумораи лидҳои фаъоли ҳар як менеҷерро ҳисоб мекунем
    const { data: leads } = await supabase
      .from("customers")
      .select("id, assigned_manager_id, status")
      .eq("company_id", companyId);

    const counts: Record<string, number> = {};
    for (const c of leads ?? []) {
      if (c.assigned_manager_id && c.status !== "closed" && c.status !== "cancelled") {
        counts[c.assigned_manager_id] = (counts[c.assigned_manager_id] ?? 0) + 1;
      }
    }

    const unassignedCount = (leads ?? []).filter(
      (c: any) => !c.assigned_manager_id && c.status !== "closed" && c.status !== "cancelled",
    ).length;

    const list = (members ?? []).map((m: any) => ({
      ...m,
      active_leads_count: counts[m.id] ?? 0,
    }));

    return {
      managers: list,
      unassigned_count: unassignedCount,
      total_leads: (leads ?? []).length,
    };
  });

const CreateManagerSchema = z.object({
  fullname: z.string().min(2, "Ному насабро ворид намоед").max(120),
  email: z.string().email("Почтаи электронии нодуруст").max(255),
  password: z.string().min(6, "Парол бояд на камтар аз 6 аломат бошад").max(72),
  phone: z.string().max(40).optional().nullable(),
  percent: z.number().min(0).max(100).optional().default(0),
});

/** Илова кардани менеҷери нав (сохтани логин, парол ва ворид кардан ба дастаи фурӯш) */
export const createCrmManager = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => CreateManagerSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const companyId = await requireOwnerCompany(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { assertReusableAccount, findAccountIdByEmail } = await import("./account-guard.server");

    const email = data.email.trim().toLowerCase();
    let authUserId: string | null = await findAccountIdByEmail(admin, email);

    if (authUserId) {
      // An existing account is reused only when it is already an ordinary member of this company.
      await assertReusableAccount(admin, authUserId, companyId);
      await admin.auth.admin.updateUserById(authUserId, {
        password: data.password,
        user_metadata: { fullname: data.fullname },
      });
    } else {
      // Сохтани корбари нав
      const { data: created, error: createErr } = await admin.auth.admin.createUser({
        email,
        password: data.password,
        email_confirm: true,
        user_metadata: { fullname: data.fullname },
      });
      if (createErr) throw new Error(`Хатогӣ ҳангоми сохтани логин: ${createErr.message}`);
      authUserId = created.user?.id ?? null;
    }

    if (!authUserId) throw new Error("Муайян кардани корбар номумкин шуд");

    // 2. Сабти профил ва ширкат
    await admin.from("profiles").upsert({
      id: authUserId,
      fullname: data.fullname,
      company_id: companyId,
      phone: data.phone ?? null,
    });

    // 3. Таъин кардани нақши manager
    await admin.from("user_roles").upsert(
      { user_id: authUserId, role: "manager" },
      { onConflict: "user_id,role" },
    );

    // 4. Сабт дар sales_team_members
    const { data: inserted, error: insErr } = await admin
      .from("sales_team_members")
      .insert({
        company_id: companyId,
        owner_user_id: userId,
        user_id: authUserId,
        email,
        phone: data.phone ?? null,
        fullname: data.fullname,
        kind: "manager",
        percent: data.percent ?? 0,
        is_active: true,
      })
      .select("*")
      .single();

    if (insErr) throw new Error(`Хатогӣ дар сабти менеҷер: ${insErr.message}`);

    return { ok: true, manager: inserted };
  });

const UpdateManagerSchema = z.object({
  id: z.string().uuid(),
  fullname: z.string().min(2).max(120).optional(),
  email: z.string().email().max(255).optional(),
  password: z.string().min(6).max(72).optional().nullable(),
  phone: z.string().max(40).optional().nullable(),
  percent: z.number().min(0).max(100).optional(),
  is_active: z.boolean().optional(),
});

/** Таҳрири маълумот ва пароли менеҷер */
export const updateCrmManager = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => UpdateManagerSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const companyId = await requireOwnerCompany(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { id, password, ...patch } = data;

    // Менеҷерро мехонем
    const { data: member, error: getErr } = await admin
      .from("sales_team_members")
      .select("*")
      .eq("id", id)
      .eq("company_id", companyId)
      .maybeSingle();

    if (getErr || !member) throw new Error("Менеҷер ёфт нашуд");

    // Агар парол дода шуда бошад ва user_id дошта бошад, пароли auth-ро нав мекунем
    if (password && member.user_id) {
      const { assertReusableAccount } = await import("./account-guard.server");
      await assertReusableAccount(admin, member.user_id, companyId);
      await admin.auth.admin.updateUserById(member.user_id, { password });
    }

    // Сабти маълумотҳои нав
    const { error: updErr } = await admin
      .from("sales_team_members")
      .update(patch)
      .eq("id", id)
      .eq("company_id", companyId);

    if (updErr) throw new Error(updErr.message);

    if (patch.fullname && member.user_id) {
      await admin
        .from("profiles")
        .update({ fullname: patch.fullname, phone: patch.phone })
        .eq("id", member.user_id)
        .eq("company_id", companyId);
    }

    return { ok: true };
  });

/** Нест кардани менеҷер */
export const deleteCrmManager = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const companyId = await requireOwnerCompany(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Лидҳои ин менеҷерро unassign мекунем
    await admin
      .from("customers")
      .update({ assigned_manager_id: null })
      .eq("company_id", companyId)
      .eq("assigned_manager_id", data.id);

    const { error } = await admin
      .from("sales_team_members")
      .delete()
      .eq("id", data.id)
      .eq("company_id", companyId);

    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Тақсими баробари ҳамаи лидҳои бесоҳиб байни менеҷерони фаъол (Round-Robin) */
export const distributeLeadsRoundRobin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabase, userId } = context;
    const companyId = await requireOwnerCompany(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Аввал кӯшиш мекунем RPC-и базаро даъват кунем
    try {
      const { data: rpcRes, error: rpcErr } = await admin.rpc("distribute_unassigned_leads", {
        _company_id: companyId,
      });
      if (!rpcErr && typeof rpcRes === "number") {
        return { count: rpcRes };
      }
    } catch {
      /* fallback ба тақсимоти дохилии Node */
    }

    // Fallback: хондани менеҷерони фаъол
    const { data: managers } = await admin
      .from("sales_team_members")
      .select("id, fullname")
      .eq("company_id", companyId)
      .eq("is_active", true)
      .order("created_at");

    if (!managers || managers.length === 0) {
      throw new Error("Ягон менеҷери фаъол ёфт нашуд. Аввал менеҷер илова намоед.");
    }

    // Хондани лидҳои бесоҳиб
    const { data: unassigned } = await admin
      .from("customers")
      .select("id")
      .eq("company_id", companyId)
      .is("assigned_manager_id", null)
      .order("created_at", { ascending: true });

    if (!unassigned || unassigned.length === 0) {
      return { count: 0 };
    }

    // Ҳисобкунии сарбории ҳозираи ҳар менеҷер
    const { data: allAssigned } = await admin
      .from("customers")
      .select("assigned_manager_id")
      .eq("company_id", companyId)
      .not("assigned_manager_id", "is", null);

    const loadMap: Record<string, number> = {};
    for (const m of managers) loadMap[m.id] = 0;
    for (const r of allAssigned ?? []) {
      if (r.assigned_manager_id && loadMap[r.assigned_manager_id] !== undefined) {
        loadMap[r.assigned_manager_id]++;
      }
    }

    let count = 0;
    for (const lead of unassigned) {
      // Менеҷер бо камтарин шумораи лид
      const sorted = [...managers].sort((a, b) => (loadMap[a.id] ?? 0) - (loadMap[b.id] ?? 0));
      const target = sorted[0];
      if (target) {
        await admin
          .from("customers")
          .update({ assigned_manager_id: target.id })
          .eq("id", lead.id)
          .eq("company_id", companyId);
        loadMap[target.id] = (loadMap[target.id] ?? 0) + 1;
        count++;
      }
    }

    return { count };
  });

/** Боргирӣ ва кэшкунии сурати лид аз WhatsApp (Wappi) */
export const fetchAndCacheLeadAvatar = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ customerId: z.string().uuid(), phone: z.string().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;
    const companyId = await getCallerCompany(supabase, userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    // Пайдо кардани аккаунти WhatsApp барои ин ширкат
    const { data: waAcc } = await admin
      .from("whatsapp_accounts")
      .select("profile_id")
      .eq("company_id", companyId)
      .eq("enabled", true)
      .maybeSingle();

    const profileId = waAcc?.profile_id;
    if (!profileId) throw new Error("Аккаунти WhatsApp пайваст нест");

    // Рақами телефонро месанҷем
    let phone = data.phone;
    if (!phone) {
      const { data: cust } = await admin
        .from("customers")
        .select("phone")
        .eq("id", data.customerId)
        .eq("company_id", companyId)
        .maybeSingle();
      phone = cust?.phone;
    }

    if (!phone) throw new Error("Рақами телефони муштарӣ муайян нест");

    const { fetchWappiAvatar, cacheAvatar } = await import("./whatsapp.server");
    const rawUrl = await fetchWappiAvatar(profileId, phone);
    if (!rawUrl) {
      return { ok: false, message: "Акси корбар дар WhatsApp дастрас нест" };
    }

    const cached = await cacheAvatar(rawUrl);
    if (!cached) {
      return { ok: false, message: "Зеркашии акс ноком шуд" };
    }

    const clean = phone.replace(/\D/g, "");
    const d9 = clean.slice(-9);

    // Дар whatsapp_chats ва customers сабт мекунем
    await admin
      .from("customers")
      .update({ avatar_url: cached })
      .eq("id", data.customerId)
      .eq("company_id", companyId);

    if (d9.length === 9) {
      await admin
        .from("whatsapp_chats")
        .update({ avatar_url: cached })
        .eq("company_id", companyId)
        .like("phone", `%${d9}`);
    }

    return { ok: true, avatar_url: cached };
  });
