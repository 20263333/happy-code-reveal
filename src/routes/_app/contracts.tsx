import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { FileSignature, Save, DollarSign } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";
import { toast } from "sonner";
import { ContractCapture } from "@/components/contract-capture";
import { ContractTemplateUploads } from "@/components/contract-template-uploads";
import { saveContractTemplate, type ContractExtractResult } from "@/lib/contract.functions";

export const Route = createFileRoute("/_app/contracts")({
  head: () => ({ meta: [{ title: "Шаблонҳои шартнома — Binosoz.tj" }, { name: "description", content: "Шаблонҳои Word ва тегҳои шартномаҳои ширкати сохтмонӣ." }, { property: "og:title", content: "Шаблонҳои шартнома — Binosoz.tj" }, { property: "og:description", content: "Шаблонҳои Word ва тегҳои шартномаҳои ширкати сохтмонӣ." }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" }] }),
  component: ContractsPage,
});

type Form = {
  contract_title: string;
  number_prefix: string;
  director_name: string;
  director_position: string;
  inn: string;
  legal_address: string;
  bank_details: string;
  phone: string;
  intro_text: string;
  body_text: string;
  footer_text: string;
  fixed_usd_rate: string;
  usd_rate_mode: "nbt" | "fixed" | "floor";
};

const EMPTY: Form = {
  contract_title: "ДОГОВОР купли-продажи",
  number_prefix: "",
  director_name: "",
  director_position: "Директор",
  inn: "",
  legal_address: "",
  bank_details: "",
  phone: "",
  intro_text: "",
  body_text: "",
  footer_text: "",
  fixed_usd_rate: "9.30",
  usd_rate_mode: "fixed",
};

function ContractsPage() {
  const { tr } = useT();
  const qc = useQueryClient();
  const { isOwner, isDirector, companyId } = useAuth();
  const [form, setForm] = useState<Form>(EMPTY);
  const canEdit = isOwner && !isDirector;

  const { data: template } = useQuery({
    queryKey: ["contract-template", companyId],
    queryFn: async () =>
      companyId
        ? (await (supabase as any).from("contract_templates").select("*").eq("company_id", companyId).order("updated_at", { ascending: false }).limit(1).maybeSingle()).data
        : null,
    enabled: !!companyId,
  });

  useEffect(() => {
    if (template) {
      setForm({
        contract_title: template.contract_title ?? EMPTY.contract_title,
        number_prefix: template.number_prefix ?? "",
        director_name: template.director_name ?? "",
        director_position: template.director_position ?? "Директор",
        inn: template.inn ?? "",
        legal_address: template.legal_address ?? "",
        bank_details: template.bank_details ?? "",
        phone: template.phone ?? "",
        intro_text: template.intro_text ?? "",
        body_text: template.body_text ?? "",
        footer_text: template.footer_text ?? "",
        fixed_usd_rate: template.fixed_usd_rate != null ? String(template.fixed_usd_rate) : "9.30",
        usd_rate_mode: (template.usd_rate_mode as any) ?? "fixed",
      });
    }
  }, [template]);

  const saveFn = useServerFn(saveContractTemplate);
  const save = useMutation({
    mutationFn: async () => {
      if (!companyId) throw new Error("no company");
      await saveFn({
        data: {
          company_id: companyId,
          ...form,
          fixed_usd_rate: form.fixed_usd_rate ? parseFloat(form.fixed_usd_rate) : null,
          usd_rate_mode: form.usd_rate_mode,
        },
      });
    },
    onSuccess: () => {
      toast.success(tr("Договор сохранён"));
      qc.invalidateQueries({ queryKey: ["contract-template", companyId] });
    },
    onError: (e: any) => toast.error(e.message),
  });

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  if (!canEdit && !isDirector) {
    return (
      <div className="space-y-6">
        <PageHeader title={tr("Договор")} />
        <EmptyState icon={FileSignature} title={tr("Только владелец компании может настраивать договор.")} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={tr("Шаблон договора")}
        subtitle={tr("Настройте один раз — он будет использоваться для всех клиентов.")}
      />

      <ContractTemplateUploads companyId={companyId ?? null} canEdit={canEdit} />

      {canEdit && <ContractCapture
        onExtracted={(data: ContractExtractResult) => {
          setForm((f) => ({
            ...f,
            contract_title: data.contract_title ?? f.contract_title,
            number_prefix: data.number_prefix ?? f.number_prefix,
            director_name: data.director_name ?? f.director_name,
            director_position: data.director_position ?? f.director_position,
            inn: data.inn ?? f.inn,
            legal_address: data.legal_address ?? f.legal_address,
            bank_details: data.bank_details ?? f.bank_details,
            phone: data.phone ?? f.phone,
            intro_text: data.intro_text ?? f.intro_text,
            body_text: data.body_text ?? f.body_text,
            footer_text: data.footer_text ?? f.footer_text,
          }));
        }}
      />}

            <div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)] space-y-4">
        <div className="flex items-center gap-2">
          <DollarSign className="h-5 w-5 text-primary" />
          <div>
            <h3 className="font-display text-base font-semibold">{tr("Танзимоти қурби доллар дар шартномаҳо ва нархгузорӣ")}</h3>
            <p className="text-xs text-muted-foreground">
              {tr("Интихоб кунед, ки нарх ва шартномаҳо бо кадом қурби доллар ҳисоб шаванд.")}
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Усули ҳисоби қурби доллар")}>
            <select
              value={form.usd_rate_mode}
              onChange={(e) => setForm((f) => ({ ...f, usd_rate_mode: e.target.value as any }))}
              disabled={!canEdit}
              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <option value="fixed">{tr("Курси собити дохилӣ (Фиксированный) — масалан 9.30 ҳамеша")}</option>
              <option value="floor">{tr("Ҳадди ақалли қурб (Коридор) — на кам аз 9.25, агар бозор боло равад аз рӯи бозор")}</option>
              <option value="nbt">{tr("Курси расмии Бонки Миллӣ (НБТ) — тағйирёбандаи бозор")}</option>
            </select>
          </Field>

          {(form.usd_rate_mode === "fixed" || form.usd_rate_mode === "floor") && (
            <Field label={form.usd_rate_mode === "fixed" ? tr("Қурби собит (1 USD = ? сомонӣ)") : tr("Ҳадди ақалли қурб (1 USD = ? сомонӣ)")}>
              <Input
                type="number"
                step="0.01"
                min="1"
                max="50"
                value={form.fixed_usd_rate}
                onChange={set("fixed_usd_rate")}
                placeholder="9.30"
                disabled={!canEdit}
              />
            </Field>
          )}
        </div>

        <div className="rounded-lg bg-muted/40 p-3 text-xs text-muted-foreground space-y-1">
          <p>
            💡 <strong>Маълумот:</strong> {form.usd_rate_mode === "fixed"
              ? `Ҳамаи ҳисоббарориҳои шартнома (пардохтҳо, нархи 1 м² бо доллар ва нархи умумӣ) ҳамеша бо қурби собити ${form.fixed_usd_rate || "9.30"} сомонӣ ҳисоб мешаванд, новобаста аз тағйироти бозор.`
              : form.usd_rate_mode === "floor"
              ? `Агар қурби бозорӣ аз ${form.fixed_usd_rate || "9.25"} паст шавад, ҳисоб бо ${form.fixed_usd_rate || "9.25"} сомонӣ мешавад. Агар қурби бозорӣ баландтар бошад, аз рӯи бозор ҳисоб мешавад.`
              : "Ҳисоб аз рӯи қурби ҳаррӯзаи Бонки Миллии Тоҷикистон (НБТ) сурат мегирад."}
          </p>
        </div>
      </div>

<div className="rounded-xl border border-border bg-card p-5 shadow-[var(--shadow-card)] space-y-5">
        <h3 className="font-display text-base font-semibold">{tr("Реквизиты и текст договора")}</h3>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={tr("Название документа")}>
            <Input value={form.contract_title} onChange={set("contract_title")} disabled={!canEdit} />
          </Field>
          <Field label={tr("Префикс номера договора")}>
            <Input value={form.number_prefix} onChange={set("number_prefix")} placeholder="№ ДКП-" disabled={!canEdit} />
          </Field>
          <Field label={tr("ФИО директора")}>
            <Input value={form.director_name} onChange={set("director_name")} disabled={!canEdit} />
          </Field>
          <Field label={tr("Должность подписанта")}>
            <Input value={form.director_position} onChange={set("director_position")} disabled={!canEdit} />
          </Field>
          <Field label={tr("ИНН")}>
            <Input value={form.inn} onChange={set("inn")} disabled={!canEdit} />
          </Field>
          <Field label={tr("Телефон")}>
            <Input value={form.phone} onChange={set("phone")} disabled={!canEdit} />
          </Field>
          <Field label={tr("Юридический адрес")}>
            <Input value={form.legal_address} onChange={set("legal_address")} disabled={!canEdit} />
          </Field>
          <Field label={tr("Банковские реквизиты")}>
            <Input value={form.bank_details} onChange={set("bank_details")} disabled={!canEdit} />
          </Field>
        </div>

        <Field label={tr("Вступительный текст")}>
          <Textarea rows={3} value={form.intro_text} onChange={set("intro_text")} disabled={!canEdit} />
        </Field>
        <Field label={tr("Основной текст / условия")}>
          <Textarea rows={8} value={form.body_text} onChange={set("body_text")} disabled={!canEdit} />
        </Field>
        <Field label={tr("Заключительный текст / подписи")}>
          <Textarea rows={3} value={form.footer_text} onChange={set("footer_text")} disabled={!canEdit} />
        </Field>

        <p className="text-xs text-muted-foreground">
          {tr("Доступные подстановки:")}{" "}
          <code className="rounded bg-muted px-1">{"{client} {passport} {phone} {address} {project} {floor} {apartment} {area} {rooms} {price} {date}"}</code>
        </p>

        {canEdit && <div className="flex justify-end">
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            <Save className="mr-1.5 h-4 w-4" />{tr("Сохранить")}
          </Button>
        </div>}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
