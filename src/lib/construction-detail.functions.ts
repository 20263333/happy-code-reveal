import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { elementInput, detailKey } from "./construction-detail";

const project = z.string().uuid();
const level = z.number().int().min(0).max(999);
const amount = z.number().finite().min(0).max(10_000_000);
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (value) =>
      !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value,
  );
export const saveConstructionElement = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => elementInput.parse(input))
  .handler(async ({ data, context }) => {
    const { assertConstructionOwner } = await import("./construction-detail.server");
    await assertConstructionOwner(context.supabase, data.project_id);
    const result = await context.supabase
      .from("construction_elements")
      .upsert(data)
      .select("element_key")
      .single();
    if (result.error) throw new Error("Қисм сабт нашуд: ошёнаро санҷед");
    return { ok: true };
  });
export const saveConstructionLevel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: project,
        level,
        label: z.string().trim().max(100),
        locked: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertConstructionOwner } = await import("./construction-detail.server");
    await assertConstructionOwner(context.supabase, data.project_id);
    const result = await context.supabase
      .from("construction_levels")
      .upsert(data)
      .select("level")
      .single();
    if (result.error) throw new Error("Ошёна сабт нашуд");
    return { ok: true };
  });
export const saveConstructionDelivery = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        id: z.string().uuid().optional(),
        project_id: project,
        level: level.nullable(),
        material: z.enum(["concrete", "rebar"]),
        quantity: z.number().finite().positive().max(1_000_000),
        delivery_date: day,
        document: z.string().trim().max(100),
        supplier: z.string().trim().max(200),
        note: z.string().trim().max(2000),
        unit_price: amount,
        post_to_warehouse: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertConstructionOwner } = await import("./construction-detail.server");
    await assertConstructionOwner(context.supabase, data.project_id);
    const { id, ...row } = data;
    const result = id
      ? await context.supabase
          .from("construction_deliveries")
          .update(row)
          .eq("id", id)
          .eq("project_id", data.project_id)
          .select("id")
          .single()
      : await context.supabase.from("construction_deliveries").insert(row).select("id").single();
    if (result.error) throw new Error("Накладной сабт нашуд: ошёнаро санҷед");
    return { ok: true };
  });
export const saveConstructionRate = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: project,
        level,
        concrete_rate: amount,
        rebar_rate: amount,
        labour_rate: amount,
        brigade: z.string().trim().max(200),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertConstructionOwner } = await import("./construction-detail.server");
    await assertConstructionOwner(context.supabase, data.project_id);
    const result = await context.supabase
      .from("construction_rates")
      .upsert(data)
      .select("level")
      .single();
    if (result.error) throw new Error("Расценка сабт нашуд: ошёнаро санҷед");
    return { ok: true };
  });
export const addConstructionPayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: project,
        level,
        amount: z.number().finite().positive().max(100_000_000),
        payment_date: day,
        note: z.string().trim().max(2000),
        post_to_cash: z.boolean(),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertConstructionOwner } = await import("./construction-detail.server");
    await assertConstructionOwner(context.supabase, data.project_id);
    const result = await context.supabase
      .from("construction_payouts")
      .insert(data)
      .select("id")
      .single();
    if (result.error) throw new Error("Пардохт сабт нашуд: ошёнаро санҷед");
    return { ok: true };
  });
export const deleteConstructionRow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: project,
        id: z.string().uuid(),
        table: z.enum(["construction_deliveries", "construction_payouts"]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertConstructionOwner } = await import("./construction-detail.server");
    await assertConstructionOwner(context.supabase, data.project_id);
    const result = await context.supabase
      .from(data.table)
      .delete()
      .eq("id", data.id)
      .eq("project_id", data.project_id)
      .select("id")
      .single();
    if (result.error) throw new Error("Сабт тоза нашуд: ошёнаро санҷед");
    return { ok: true };
  });
export const saveElementPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) =>
    z
      .object({
        project_id: project,
        element_key: detailKey,
        photo_kind: z.enum(["rebar", "concrete"]),
        image: z.string().max(8_388_672),
        note: z.string().trim().max(2000),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { uploadConstructionPhoto } = await import("./construction-detail.server");
    return uploadConstructionPhoto(context.supabase, context.userId, data);
  });
export const deleteElementPhoto = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => z.object({ project_id: project, id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { assertConstructionOwner } = await import("./construction-detail.server");
    await assertConstructionOwner(context.supabase, data.project_id);
    const row = await context.supabase
      .from("construction_photos")
      .select("photo_path")
      .eq("project_id", data.project_id)
      .eq("id", data.id)
      .single();
    if (row.error) throw new Error("Акс ёфт нашуд");
    const removed = await context.supabase
      .from("construction_photos")
      .delete()
      .eq("project_id", data.project_id)
      .eq("id", data.id)
      .select("id")
      .single();
    if (removed.error) throw new Error("Акс тоза нашуд");
    const file = await context.supabase.storage
      .from("construction-photos")
      .remove([row.data.photo_path]);
    if (file.error) throw new Error("Сабти акс тоза шуд, аммо файл тоза нашуд");
    return { ok: true };
  });
