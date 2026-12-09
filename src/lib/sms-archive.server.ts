import type { OsonCfg, SmsResult } from "./sms-core.server";

export type SmsArchiveMeta = {
  company_id: string;
  stage: string;
  schedule_id?: string;
  due_date?: string;
  reminder_key?: string;
};

// Save before contacting the provider: an archive failure must not create an
// unrecorded SMS. Never retry the external send after a result-write failure.
export async function dispatchArchivedSms(
  admin: any,
  cfg: OsonCfg,
  phone: string,
  message: string,
  meta: SmsArchiveMeta,
  send: (cfg: OsonCfg, phone: string, message: string) => Promise<SmsResult>,
): Promise<SmsResult> {
  const id = crypto.randomUUID();
  const { error: saveError } = await admin.from("sms_logs").insert({
    ...meta, id, customer_phone: phone, message, status: "pending", error: null,
  });
  if (saveError) {
    console.error("[sms] archive insert failed", saveError.code ?? "unknown");
    return { ok: false, error: "СМС фиристода нашуд: захира кардани паём ба архив ноком шуд." };
  }

  let result: SmsResult;
  try {
    result = await send(cfg, phone, message);
  } catch {
    result = { ok: false, error: "Натиҷаи фиристодани СМС номаълум аст. Пеш аз такрор санҷед." };
  }
  const { error: updateError } = await admin.from("sms_logs").update({
    status: result.ok ? "sent" : "failed",
    error: result.ok ? null : result.error,
  }).eq("id", id).eq("company_id", meta.company_id);
  if (updateError) {
    console.error("[sms] archive result update failed", updateError.code ?? "unknown");
    return { ok: false, error: "Паём дар архив захира шуд, аммо ҳолати фиристодан нав нашуд. СМС-ро такроран нафиристед; аввал ҳолаташро санҷед." };
  }
  return result;
}