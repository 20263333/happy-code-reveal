import { DocumentTemplateTags } from "@/components/document-template-tags";
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { FileType2, CalendarDays, Receipt, Upload, Trash2, Loader2, CheckCircle2, Download } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { NewBadge } from "@/components/new-badge";
import { toast } from "sonner";
import { uploadContractTemplateDocx, deleteContractTemplateDocx } from "@/lib/contract.functions";

type Kind = "full" | "installment" | "shop_full" | "shop_installment" | "schedule" | "receipt" | "expense_receipt";

type Column =
  | "docx_full_path"
  | "docx_installment_path"
  | "docx_shop_full_path"
  | "docx_shop_installment_path"
  | "docx_schedule_path"
  | "docx_receipt_path"
  | "docx_expense_receipt_path";

const META: Record<Kind, { column: Column; title: string; hint: string }> = {
  full: {
    column: "docx_full_path",
    title: "Шартномаи 100% (пардохти пурра)",
    hint: "Файли Word (.docx) бо ҷойгузорҳо: {{client_full_name}}, {{apt_number}}, {{total_price}} ва ғ.",
  },
  installment: {
    column: "docx_installment_path",
    title: "Шартномаи рассрочка",
    hint: "Файли Word (.docx) барои фурӯши қисм-қисм бо ҷадвали пардохт.",
  },
  schedule: {
    column: "docx_schedule_path",
    title: "Шаблони график (ҷадвали пардохтҳо)",
    hint: "Файли Word (.docx) барои графики пардохт бо тегҳои {{client_full_name}}, {{#rows}} {{n}} {{date}} {{amount_line}} {{/rows}}.",
  },
  receipt: {
    column: "docx_receipt_path",
    title: "Шаблони чек (квитансияи пардохт)",
    hint: "Файли Word (.docx) барои чеки пардохти муштарӣ бо тегҳои {{receipt_number}}, {{amount}}, {{client_full_name}}, {{block}} ва ғ.",
  },
  expense_receipt: {
    column: "docx_expense_receipt_path",
    title: "Шаблони чеки расход",
    hint: "Файли Word (.docx) барои чеки хароҷот бо тегҳои {{expense_number}}, {{amount}}, {{category}}, {{description}} ва ғ.",
  },
  shop_full: {
    column: "docx_shop_full_path",
    title: "Мағоза — шартномаи 100%",
    hint: "Барои мағозаҳо (этажи 0 ва 1). Худкор интихоб мешавад.",
  },
  shop_installment: {
    column: "docx_shop_installment_path",
    title: "Мағоза — шартномаи рассрочка",
    hint: "Барои мағозаҳо (этажи 0 ва 1) бо ҷадвали пардохт.",
  },
};

export function ContractTemplateUploads({ companyId, canEdit }: { companyId: string | null; canEdit: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)] space-y-4">
      <div>
        <h3 className="font-display text-base font-semibold">Шаблонҳои шартнома ва чекҳо (DOCX)</h3>
        <p className="text-xs text-muted-foreground">
          Ҳар як шаблонро як маротиба илова кунед — барнома маълумоти мизоҷ ё хароҷотро ба он мегузорад ва барои чоп мебарорад.
        </p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Slot kind="full" companyId={companyId} canEdit={canEdit} />
        <Slot kind="installment" companyId={companyId} canEdit={canEdit} />
        <Slot kind="schedule" companyId={companyId} canEdit={canEdit} />
        <Slot kind="receipt" companyId={companyId} canEdit={canEdit} />
        <Slot kind="expense_receipt" companyId={companyId} canEdit={canEdit} />
        <Slot kind="shop_full" companyId={companyId} canEdit={canEdit} />
        <Slot kind="shop_installment" companyId={companyId} canEdit={canEdit} />
      </div>
      <DocumentTemplateTags />
    </div>
  );
}

export function ReceiptTemplateUpload({ companyId, canEdit }: { companyId: string | null; canEdit: boolean }) {
  return <Slot kind="receipt" companyId={companyId} canEdit={canEdit} />;
}

export function ExpenseReceiptTemplateUpload({ companyId, canEdit }: { companyId: string | null; canEdit: boolean }) {
  return <Slot kind="expense_receipt" companyId={companyId} canEdit={canEdit} />;
}

function Slot({ kind, companyId, canEdit }: { kind: Kind; companyId: string | null; canEdit: boolean }) {
  const qc = useQueryClient();
  const meta = META[kind];
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const uploadFn = useServerFn(uploadContractTemplateDocx);
  const deleteFn = useServerFn(deleteContractTemplateDocx);

  const { data: path } = useQuery({
    queryKey: ["contract-tpl-file", companyId, meta.column],
    queryFn: async () => {
      if (!companyId) return null;
      const { data } = await (supabase as any)
        .from("contract_templates")
        .select(meta.column)
        .eq("company_id", companyId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      return (data?.[meta.column] as string | null) ?? null;
    },
    enabled: !!companyId,
  });

  const upload = async (file: File) => {
    if (!companyId) return;
    if (!file.name.toLowerCase().endsWith(".docx")) {
      toast.error("Танҳо файли .docx қабул мешавад");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      toast.error("Файл аз 20 MB зиёд аст");
      return;
    }
    setBusy(true);
    try {
      const reader = new FileReader();
      const base64Promise = new Promise<string>((resolve, reject) => {
        reader.onload = () => {
          const res = reader.result as string;
          const base64 = res.split(",")[1];
          if (!base64) reject(new Error("Файл холӣ аст")); else resolve(base64);
        };
        reader.onerror = reject;
      });
      reader.readAsDataURL(file);
      const file_base64 = await base64Promise;

      await uploadFn({
        data: {
          company_id: companyId,
          kind,
          file_base64,
          file_name: file.name,
        },
      });
      qc.invalidateQueries({ queryKey: ["contract-tpl-file", companyId, meta.column] });
      qc.invalidateQueries({ queryKey: ["contract-template", companyId] });
      toast.success("Шаблон илова шуд");
    } catch (e: any) {
      toast.error(e?.message ?? "Хатогӣ ҳангоми боркунӣ");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async () => {
    if (!companyId) return;
    setBusy(true);
    try {
      await deleteFn({ data: { company_id: companyId, kind } });
      qc.invalidateQueries({ queryKey: ["contract-tpl-file", companyId, meta.column] });
      qc.invalidateQueries({ queryKey: ["contract-template", companyId] });
      toast.success("Нест карда шуд");
    } catch (e: any) {
      toast.error(e?.message ?? "Хатогӣ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-border/70 bg-muted/20 p-4 space-y-3">
      <div className="flex items-start gap-2">
        {kind === "schedule" ? (
          <CalendarDays className="mt-0.5 h-4 w-4 text-primary" />
        ) : kind === "receipt" || kind === "expense_receipt" ? (
          <Receipt className="mt-0.5 h-4 w-4 text-primary" />
        ) : (
          <FileType2 className="mt-0.5 h-4 w-4 text-primary" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="text-sm font-medium">{meta.title}</p>
            {(kind === "schedule" || kind === "receipt" || kind === "expense_receipt") && (
              <NewBadge since="2026-11-29T14:00:00Z" durationHours={24} />
            )}
          </div>
          <p className="text-xs text-muted-foreground">{meta.hint}</p>
        </div>
      </div>

      {path ? (
        <p className="flex items-center gap-1.5 truncate text-xs text-emerald-600">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          {path.split("/").pop()}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Шаблони стандартӣ истифода мешавад</p>
      )}

      <div className="pt-2 border-t border-border/50 flex flex-wrap items-center gap-2">
        <a
          href={
            kind === "full"
              ? "/contract-templates/yusuf-100-clean.docx"
              : kind === "installment"
              ? "/contract-templates/installment.docx"
              : kind === "schedule"
              ? "/contract-templates/payment-schedule.docx"
              : kind === "receipt"
              ? "/contract-templates/receipt.docx"
              : kind === "expense_receipt"
              ? "/contract-templates/receipt.docx"
              : "/contract-templates/full-payment.docx"
          }
          download
          className="inline-flex items-center gap-1 text-xs text-primary hover:underline font-medium"
        >
          <Download className="h-3 w-3" />
          {kind === "full" ? "Боргирии намунаи Юсуф Бунёдкор (100%)" : "Боргирии намунаи Word (.docx)"}
        </a>
      </div>

      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".docx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
          <Button size="sm" variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Upload className="mr-1.5 h-4 w-4" />}
            {path ? "Иваз кардан" : "Илова кардани шаблон"}
          </Button>
          {path && (
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove()}>
              <Trash2 className="mr-1.5 h-4 w-4" />
              Нест кардан
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
