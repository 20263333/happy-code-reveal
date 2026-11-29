import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const sellCarSchema = z.object({
  barter_id: z.string().uuid(),
  sold_price: z.number().min(0),
  sold_date: z.string(),
  buyer_name: z.string().nullable().optional(),
  buyer_phone: z.string().nullable().optional(),
  sold_notes: z.string().nullable().optional(),
});

export const sellBarterCarFn = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => sellCarSchema.parse(d))
  .handler(async ({ data, context }) => {
    const { supabase, user } = context;
    if (!user) throw new Error("Аутентификатсия лозим аст");

    // 1. Бартерро мегирем
    const { data: barter, error: bErr } = await (supabase as any)
      .from("barter_deals")
      .select("*")
      .eq("id", data.barter_id)
      .single();

    if (bErr || !barter) throw new Error("Муомилаи бартерӣ ёфт нашуд");

    const acceptedPrice = Number(barter.estimated_value || 0);
    const soldPrice = Number(data.sold_price || 0);
    const loss = Math.max(acceptedPrice - soldPrice, 0);
    const profit = Math.max(soldPrice - acceptedPrice, 0);

    // 2. Ҳолати мошинро 'sold' карда, маблағи фурӯш ва зарарро сабт мекунем
    const { error: updErr } = await (supabase as any)
      .from("barter_deals")
      .update({
        status: "sold",
        sold_price: soldPrice,
        loss_amount: loss,
        profit_amount: profit,
        sold_date: data.sold_date,
        buyer_name: data.buyer_name || null,
        buyer_phone: data.buyer_phone || null,
        sold_notes: data.sold_notes || null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", barter.id);

    if (updErr) throw updErr;

    // 3. Агар зарар дида бошем (loss > 0), онро дар car_damages сабт мекунем то фоидаи шарикон дуруст ҳисоб шавад
    if (loss > 0 && barter.project_id) {
      const vehicleTitle = `${barter.brand_model || 'Авто'} ${barter.state_number ? `(${barter.state_number})` : ''}`.trim();
      const notes = `Зарари бартер: Қабул ${acceptedPrice} сом, фурӯш ${soldPrice} сом. Зарар: ${loss} сом.${barter.client_name ? ` Муштарӣ: ${barter.client_name}` : ''}`;
      
      const { data: proj } = await (supabase as any)
        .from("projects")
        .select("company_id")
        .eq("id", barter.project_id)
        .maybeSingle();

      await (supabase as any).from("car_damages").insert({
        company_id: proj?.company_id ?? barter.company_id,
        project_id: barter.project_id,
        damage_date: data.sold_date,
        vehicle: vehicleTitle,
        amount: loss,
        notes,
        created_by: user.id,
      });
    }

    return {
      ok: true,
      acceptedPrice,
      soldPrice,
      loss,
      profit,
    };
  });
