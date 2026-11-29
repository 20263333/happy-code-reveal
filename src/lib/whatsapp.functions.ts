import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Фиристодани паёми WhatsApp аз CRM тавассути Wappi API. */
export const sendWhatsappMessage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { chatRowId: string; body: string }) =>
    z.object({ chatRowId: z.string().uuid(), body: z.string().min(1).max(4000) }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: chat, error: chatErr } = await supabase
      .from("whatsapp_chats")
      .select("id, company_id, chat_id, phone, profile_id, customer_id")
      .eq("id", data.chatRowId)
      .maybeSingle();
    if (chatErr || !chat) throw new Error("Чат ёфт нашуд");

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { wappiSendText, logWa } = await import("@/lib/whatsapp.server");

    let profileId = chat.profile_id as string | null;
    if (!profileId) {
      const { data: acc } = await supabaseAdmin
        .from("whatsapp_accounts")
        .select("profile_id")
        .eq("company_id", chat.company_id)
        .eq("enabled", true)
        .limit(1)
        .maybeSingle();
      profileId = acc?.profile_id ?? null;
    }
    if (!profileId) throw new Error("Профили Wappi танзим нашудааст");

    // 1) паём дар ҳолати pending сабт мешавад
    const { data: msg, error: insErr } = await supabaseAdmin
      .from("whatsapp_messages")
      .insert({
        company_id: chat.company_id,
        chat_id: chat.id,
        customer_id: chat.customer_id,
        direction: "outgoing",
        body: data.body,
        message_type: "text",
        status: "pending",
        created_by: userId,
      })
      .select("id")
      .single();
    if (insErr || !msg) throw new Error(insErr?.message ?? "Паём сабт нашуд");

    // 2) даъвати Wappi API
    const res = await wappiSendText(profileId, chat.phone as string, data.body);

    if (!res.ok) {
      await supabaseAdmin
        .from("whatsapp_messages")
        .update({ status: "failed", error_text: res.error })
        .eq("id", msg.id);
      await logWa(supabaseAdmin as any, {
        company_id: chat.company_id,
        event: "send",
        level: "error",
        message: "Фиристодан ноком шуд: " + res.error,
      });
      throw new Error(res.error);
    }

    const { error: sentError } = await supabaseAdmin
      .from("whatsapp_messages")
      .update({ status: "sent", wappi_message_id: res.messageId })
      .eq("id", msg.id);
    if (sentError) throw new Error("Паём фиристода шуд, аммо ҳолати он сабт нашуд; журналро санҷед.");
    // A delivery status can arrive before the send call returns its message id.
    await supabaseAdmin.rpc("recover_wappi_events", { _limit: 10 });
    await supabaseAdmin
      .from("whatsapp_chats")
      .update({
        last_message_text: data.body,
        last_message_at: new Date().toISOString(),
        last_direction: "outgoing",
      })
      .eq("id", chat.id);
    await logWa(supabaseAdmin as any, {
      company_id: chat.company_id,
      event: "send",
      message: "Паём фиристода шуд",
      detail: { message_id: res.messageId },
    });

    // Ба барномаи дуюм: паёми баромада (аз менеҷер) фавран синхрон мешавад
    try {
      const { pushFunnelEvent } = await import("@/lib/funnel-sync.server");
      await pushFunnelEvent(
        "message.created",
        { id: chat.company_id as string },
        {
          lead_id: chat.customer_id ?? null,
          chat_id: chat.id,
          phone: chat.phone,
          message: {
            direction: "outgoing",
            body: data.body,
            message_type: "text",
            media_url: null,
            status: "sent",
            sent_at: new Date().toISOString(),
          },
        },
      );
    } catch {
      /* синхронизатсия хатогии фиристоданро вайрон намекунад */
    }

    return { ok: true, messageId: res.messageId, id: msg.id };
  });


/** Санҷиши танзимоти интегратсия (бе ифшои калидҳо). */
export const whatsappIntegrationStatus = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async () => ({
    apiTokenSet: Boolean(process.env["WAPPI_API_TOKEN"]),
    webhookTokenSet: Boolean(process.env["WAPPI_WEBHOOK_AUTH_TOKEN"]),
  }));


/** Нест кардани чати WhatsApp ва паёмҳои он (барои роҳбар ва директор) */
export const deleteWhatsappChat = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { chatId: string; alsoDeleteCustomer?: boolean }) =>
    z.object({ chatId: z.string().uuid(), alsoDeleteCustomer: z.boolean().optional() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: userCompany } = await supabase.rpc("user_company_id", { _user_id: userId });
    const [{ data: isOwner }, { data: isDirector }, { data: isAdmin }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "owner" }),
      supabase.rpc("is_director", { _user_id: userId }),
      supabase.rpc("is_platform_admin", { _user_id: userId }),
    ]);

    if (!isOwner && !isDirector && !isAdmin) {
      throw new Error("Иҷозат нест: танҳо роҳбар ё директор метавонад чатро нест кунад");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: chat, error: findErr } = await admin
      .from("whatsapp_chats")
      .select("id, company_id, customer_id, phone")
      .eq("id", data.chatId)
      .maybeSingle();

    if (findErr || !chat) throw new Error("Чат ёфт нашуд");
    if (!isAdmin && chat.company_id && userCompany && chat.company_id !== userCompany) {
      throw new Error("Шумо ба ин ширкат дастрасӣ надоред");
    }

    // 1. Паёмҳои ин чатро нест мекунем
    await admin.from("whatsapp_messages").delete().eq("chat_id", chat.id);

    // 2. Худи чатро нест мекунем
    await admin.from("whatsapp_chats").delete().eq("id", chat.id);

    // 3. Агар дархости нест кардани худи лид низ бошад ва ӯ фурӯш надошта бошад
    if (data.alsoDeleteCustomer && chat.customer_id) {
      const { data: sales } = await admin
        .from("sales")
        .select("id")
        .eq("customer_id", chat.customer_id)
        .limit(1);

      if (!sales || sales.length === 0) {
        await admin.from("customer_interactions").delete().eq("customer_id", chat.customer_id);
        await admin.from("customer_tasks").delete().eq("customer_id", chat.customer_id);
        await admin.from("customer_documents").delete().eq("customer_id", chat.customer_id);
        await admin.from("whatsapp_messages").delete().eq("customer_id", chat.customer_id);
        await admin.from("whatsapp_chats").delete().eq("customer_id", chat.customer_id);
        await admin.from("customers").delete().eq("id", chat.customer_id);
      }
    }

    return { ok: true };
  });

/** Нест кардани лиди CRM аз ҷониби роҳбар ё директор */
export const deleteCrmLead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: { customerId: string }) =>
    z.object({ customerId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabase, userId } = context;

    const { data: userCompany } = await supabase.rpc("user_company_id", { _user_id: userId });
    const [{ data: isOwner }, { data: isDirector }, { data: isAdmin }] = await Promise.all([
      supabase.rpc("has_role", { _user_id: userId, _role: "owner" }),
      supabase.rpc("is_director", { _user_id: userId }),
      supabase.rpc("is_platform_admin", { _user_id: userId }),
    ]);

    if (!isOwner && !isDirector && !isAdmin) {
      throw new Error("Иҷозат нест: танҳо роҳбар ё директор метавонад лидро нест кунад");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;

    const { data: cust, error: findErr } = await admin
      .from("customers")
      .select("id, company_id, fullname, funnel_stage")
      .eq("id", data.customerId)
      .maybeSingle();

    if (findErr || !cust) throw new Error("Лид ёфт нашуд");
    if (!isAdmin && cust.company_id && userCompany && cust.company_id !== userCompany) {
      throw new Error("Шумо ба ин ширкат дастрасӣ надоред");
    }

    // Санҷиши мавҷудияти шартномаҳо ва фурӯш
    const { data: sales } = await admin
      .from("sales")
      .select("id")
      .eq("customer_id", cust.id)
      .limit(1);

    if (sales && sales.length > 0) {
      throw new Error("Ин муштарӣ шартнома ё фурӯш дорад, нест карда намешавад! Танҳо лидҳоро нест кардан мумкин аст.");
    }

    // 1. Паёмҳо ва чатҳои марбут ба ин муштарӣ
    const { data: chats } = await admin
      .from("whatsapp_chats")
      .select("id")
      .eq("customer_id", cust.id);

    if (chats && chats.length > 0) {
      const chatIds = chats.map((c: any) => c.id);
      await admin.from("whatsapp_messages").delete().in("chat_id", chatIds);
      await admin.from("whatsapp_chats").delete().in("id", chatIds);
    }
    await admin.from("whatsapp_messages").delete().eq("customer_id", cust.id);
    await admin.from("whatsapp_chats").delete().eq("customer_id", cust.id);

    // 2. Алоқаҳо, вазифаҳо, ҳуҷҷатҳо
    await admin.from("customer_interactions").delete().eq("customer_id", cust.id);
    await admin.from("customer_tasks").delete().eq("customer_id", cust.id);
    await admin.from("customer_documents").delete().eq("customer_id", cust.id);

    // 3. Сабти худи муштарӣ
    const { error: delErr } = await admin.from("customers").delete().eq("id", cust.id);
    if (delErr) throw new Error(delErr.message);

    return { ok: true };
  });
