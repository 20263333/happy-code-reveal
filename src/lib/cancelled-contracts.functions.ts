import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const cancelContractSchema = z.object({
  sale_id: z.string().uuid(),
  penalty_amount: z.number().min(0).default(0),
  receipt_photo_url: z.string().nullable().optional(),
  reason: z.string().nullable().optional(),
});

export const cancelContractFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => cancelContractSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, user } = context;
    if (!user) throw new Error("Аутентификатсия лозим аст");

    // 1. Sale-ро бо муштарӣ, квартира ва лоиҳа мегирем
    const { data: sale, error: sErr } = await (supabase as any)
      .from("sales")
      .select("id, sale_number, full_price, paid_amount, project_id, company_id, customer_id, apartment_id, currency, customer:customers(id, fullname, phone), apartment:apartments(id, apartment_number)")
      .eq("id", data.sale_id)
      .single();

    if (sErr || !sale) throw new Error("Шартнома ёфт нашуд");

    const fullPrice = Number(sale.full_price || 0);
    const paidAmount = Number(sale.paid_amount || 0);
    const penalty = Math.min(Math.max(Number(data.penalty_amount || 0), 0), paidAmount);
    const refund = Math.max(paidAmount - penalty, 0);

    // 2. Ба ҷадвали cancelled_contracts сабт мекунем (архив)
    const { error: cErr } = await (supabase as any).from("cancelled_contracts").insert({
      company_id: sale.company_id,
      project_id: sale.project_id,
      sale_id: sale.id,
      customer_id: sale.customer_id,
      customer_name: sale.customer?.fullname || null,
      customer_phone: sale.customer?.phone || null,
      apartment_id: sale.apartment_id,
      apartment_number: sale.apartment?.apartment_number || null,
      full_price: fullPrice,
      paid_amount: paidAmount,
      penalty_amount: penalty,
      refund_amount: refund,
      receipt_photo_url: data.receipt_photo_url || null,
      reason: data.reason || null,
      cancelled_by: user.id,
    });
    if (cErr) throw new Error(`Хатогӣ дар сабти архиви шартномаи қатъшуда: ${cErr.message}`);

    // 3. Агар баргардонидани маблағ бошад, бевосита дар хароҷот (expenses) мешинад
    if (refund > 0) {
      const desc = `Қатъи шартнома №${sale.sale_number || ''} (${sale.customer?.fullname || 'Муштарӣ'}) — Баргардонидани маблағ аз касса бо тарҳи ҷаримаи ${penalty} сом.`;
      const { error: expErr } = await (supabase as any).from("expenses").insert({
        project_id: sale.project_id,
        amount: refund,
        category: "other",
        description: desc,
        funding_source: "Касса",
        payment_method: "cash",
        invoice_file: data.receipt_photo_url || null,
        created_by: user.id,
        expense_date: new Date().toISOString().slice(0, 10),
      });
      if (expErr) console.error("Expense insert warning:", expErr);
    }

    // 4. Ҳолати шартномаро ба 'cancelled' мегузорем
    const { error: updSaleErr } = await (supabase as any)
      .from("sales")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", sale.id);
    if (updSaleErr) throw updSaleErr;

    // 5. Квартираро озод мекунем (status = 'empty')
    if (sale.apartment_id) {
      await (supabase as any)
        .from("apartments")
        .update({ status: "empty", updated_at: new Date().toISOString() })
        .eq("id", sale.apartment_id);
    }

    // 6. Графики пардохтҳои ояндаи ин шартномаро тоза мекунем
    await (supabase as any)
      .from("payment_schedule")
      .delete()
      .eq("sale_id", sale.id);

    // 7. Агар бартери вобаста дошта бошад, эзоҳ медиҳем
    await (supabase as any)
      .from("barter_deals")
      .update({ note: `Шартномаи асосӣ қатъ карда шуд санаи ${new Date().toLocaleDateString("tg-TJ")}` })
      .eq("sale_id", sale.id);

    return {
      ok: true,
      refund,
      penalty,
      paidAmount,
      fullPrice,
    };
  });
