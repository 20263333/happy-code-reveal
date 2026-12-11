import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { checkedPhoto } from "./image-bytes";

export async function assertConstructionOwner(client: SupabaseClient<Database>, projectId: string) {
  const owner = await client.rpc("construction_is_owner", { p_project: projectId });
  if (owner.error || !owner.data) throw new Error("Танҳо соҳиби ширкат метавонад тағйир диҳад");
  const row = await client.from("projects").select("company_id").eq("id", projectId).single();
  if (row.error || !row.data.company_id) throw new Error("Блок ёфт нашуд");
  return row.data.company_id;
}
export async function uploadConstructionPhoto(
  client: SupabaseClient<Database>,
  userId: string,
  data: {
    project_id: string;
    element_key: string;
    photo_kind: "rebar" | "concrete";
    image: string;
    note: string;
  },
) {
  const company = await assertConstructionOwner(client, data.project_id);
  const locked = await client
    .from("construction_levels")
    .select("locked")
    .eq("project_id", data.project_id)
    .eq("level", Number(data.element_key.split(":")[0]))
    .maybeSingle();
  if (locked.error || locked.data?.locked) throw new Error("Ошёна барои таҳрир баста аст");
  const image = checkedPhoto(data.image);
  const path = `${company}/${data.project_id}/${crypto.randomUUID()}.${image.ext}`;
  const uploaded = await client.storage
    .from("construction-photos")
    .upload(path, image.bytes, { contentType: image.mime });
  if (uploaded.error) throw new Error("Акс бор нашуд");
  const inserted = await client
    .from("construction_photos")
    .insert({
      company_id: company,
      project_id: data.project_id,
      element_key: data.element_key,
      photo_kind: data.photo_kind,
      photo_path: path,
      note: data.note || null,
      created_by: userId,
    });
  if (inserted.error) {
    await client.storage.from("construction-photos").remove([path]);
    throw new Error("Акс сабт нашуд");
  }
  return { ok: true };
}
