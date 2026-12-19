import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import type { EditorView } from "prosemirror-view";
import { DocxEditor, type DocxEditorRef } from "@eigenpal/docx-editor-react";
import "@eigenpal/docx-editor-react/styles.css";
import { ArrowLeft, Download, Loader2, Save, Tags, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n";
import { uploadContractTemplateDocx } from "@/lib/contract.functions";
import { TEMPLATE_SLOTS, type TemplateSlotKind } from "@/lib/contract-template-kinds";
import { CONTRACT_TAGS, EXPENSE_RECEIPT_TAGS, RECEIPT_TAGS } from "@/lib/pdf-templates/template-tags";
import { checkTemplateDocx } from "@/lib/pdf-templates/template-check";
import { docxEditorRu } from "@/lib/docx-editor-ru";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

function toBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function saveFile(buffer: ArrayBuffer, name: string) {
  const url = URL.createObjectURL(new Blob([buffer], { type: DOCX_MIME }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ContractTemplateEditor({ kind, companyId, canEdit }: { kind: TemplateSlotKind; companyId: string; canEdit: boolean }) {
  const { tr } = useT();
  const slot = TEMPLATE_SLOTS[kind];
  const qc = useQueryClient();
  const uploadFn = useServerFn(uploadContractTemplateDocx);
  const editorRef = useRef<DocxEditorRef>(null);
  const viewRef = useRef<EditorView | null>(null);
  // Opening a document reports a change too; only what follows the person's own input counts as unsaved.
  const touched = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [savedHere, setSavedHere] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showTags, setShowTags] = useState(false);
  const [search, setSearch] = useState("");

  // Loaded once per visit and kept out of the shared screen cache: that cache is stored as text,
  // where a Word file cannot live, and a reload while typing must never replace the document.
  const [source, setSource] = useState<{ data?: { buffer: ArrayBuffer; own: boolean }; error?: string }>({});
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setSource({});
    (async () => {
      const { data, error } = await (supabase as any)
        .from("contract_templates")
        .select(slot.column)
        .eq("company_id", companyId)
        .order("updated_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const path = (data?.[slot.column] as string | null) ?? null;
      if (path) {
        const file = await supabase.storage.from("contract-templates").download(path);
        if (file.error || !file.data) throw new Error(file.error?.message ?? "Файл ёфт нашуд");
        return { buffer: await file.data.arrayBuffer(), own: true };
      }
      const res = await fetch(slot.sample);
      if (!res.ok) throw new Error("Шаблони намунавӣ ёфт нашуд");
      return { buffer: await res.arrayBuffer(), own: false };
    })().then(
      (data) => {
        if (!cancelled) setSource({ data });
      },
      (e: unknown) => {
        if (!cancelled) setSource({ error: e instanceof Error ? e.message : "Хатогӣ" });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [companyId, slot.column, slot.sample, attempt]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const tags = slot.tags === "receipt" ? RECEIPT_TAGS : slot.tags === "expense" ? EXPENSE_RECEIPT_TAGS : CONTRACT_TAGS;
  const shownTags = useMemo(() => {
    const q = search.trim().toLowerCase();
    return q ? tags.filter(([key, label]) => key.toLowerCase().includes(q) || label.toLowerCase().includes(q)) : tags;
  }, [tags, search]);

  const insertTag = (key: string) => {
    const view = viewRef.current;
    if (!view) return;
    touched.current = true;
    view.dispatch(view.state.tr.insertText(`{{${key}}}`));
    editorRef.current?.focus();
    setDirty(true);
  };

  const current = async () => {
    const buffer = await editorRef.current?.save();
    if (!buffer) throw new Error("Ҳуҷҷат омода нест");
    return buffer;
  };

  const save = async () => {
    setSaving(true);
    try {
      const buffer = await current();
      const check = checkTemplateDocx(buffer);
      if (!check.ok) {
        toast.error(check.message, { duration: 12000 });
        return;
      }
      await uploadFn({ data: { company_id: companyId, kind, file_base64: toBase64(buffer), file_name: `${kind}.docx` } });
      qc.invalidateQueries({ queryKey: ["contract-tpl-file", companyId, slot.column] });
      qc.invalidateQueries({ queryKey: ["contract-template", companyId] });
      setDirty(false);
      setSavedHere(true);
      toast.success(tr("Шаблон сабт шуд"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Сабт нашуд"));
    } finally {
      setSaving(false);
    }
  };

  const download = async () => {
    try {
      saveFile(await current(), `${kind}.docx`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tr("Хатогӣ"));
    }
  };

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="grid grid-cols-[minmax(0,1fr)] items-center gap-2 sm:flex sm:flex-wrap">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button asChild size="sm" variant="ghost" className="shrink-0">
            <Link
              to="/contracts"
              onClick={(e) => {
                if (dirty && !window.confirm(tr("Тағйиротҳо сабт нашудаанд. Аз саҳифа мебароед?"))) e.preventDefault();
              }}
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              {tr("Бозгашт")}
            </Link>
          </Button>
          <div className="min-w-0">
            <h1 className="truncate font-display text-base font-semibold">{tr(slot.title)}</h1>
            <p className="truncate text-xs text-muted-foreground" data-testid="template-state">
              {source.data
                ? dirty
                  ? tr("Тағйиротҳо ҳанӯз сабт нашудаанд")
                  : source.data.own || savedHere
                    ? tr("Шаблони ширкати шумо")
                    : tr("Шаблони намунавӣ — баъди сабт шаблони шумо мешавад")
                : tr("Бор шуда истодааст...")}
            </p>
          </div>
        </div>
        <div className="flex max-w-full flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowTags((v) => !v)} aria-pressed={showTags}>
            <Tags className="mr-1.5 h-4 w-4" />
            {tr("Тегҳо")}
          </Button>
          <Button size="sm" variant="outline" disabled={!source.data} onClick={() => void download()}>
            <Download className="mr-1.5 h-4 w-4" />
            {tr("Боргирии Word")}
          </Button>
          {canEdit && (
            <Button size="sm" disabled={!source.data || saving} onClick={() => void save()}>
              {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Save className="mr-1.5 h-4 w-4" />}
              {tr("Сабт кардан")}
            </Button>
          )}
        </div>
      </div>

      <div className="flex min-w-0 flex-col gap-3 lg:flex-row">
        <div
          className="h-[calc(100dvh-13rem)] min-h-[480px] min-w-0 flex-1 overflow-hidden rounded-xl border border-border bg-white text-black [&_.docx-editor>section[aria-live]]:hidden"
          onKeyDownCapture={() => (touched.current = true)}
          onPointerDownCapture={() => (touched.current = true)}
          onPasteCapture={() => (touched.current = true)}
          onDropCapture={() => (touched.current = true)}
        >
          {source.error ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-sm">
              <p>{tr("Шаблон бор нашуд")}: {source.error}</p>
              <Button size="sm" variant="outline" onClick={() => setAttempt((n) => n + 1)}>{tr("Аз нав кӯшиш кардан")}</Button>
            </div>
          ) : !source.data ? (
            <div className="flex h-full items-center justify-center gap-2 text-sm text-neutral-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              {tr("Бор шуда истодааст...")}
            </div>
          ) : (
            <DocxEditor
              ref={editorRef}
              documentBuffer={source.data.buffer}
              mode="editing"
              readOnly={!canEdit}
              colorMode="light"
              showFileOpen={false}
              showHelpMenu={false}
              showRuler
              rulerUnit="cm"
              documentName={tr(slot.title)}
              documentNameEditable={false}
              i18n={docxEditorRu}
              onChange={() => {
                if (touched.current) setDirty(true);
              }}
              onEditorViewReady={(view) => {
                viewRef.current = view;
              }}
              onError={(e) => toast.error(e.message)}
              style={{ height: "100%" }}
            />
          )}
        </div>

        {showTags && (
          <aside className="flex max-h-[60dvh] min-w-0 flex-col rounded-xl border border-border bg-card p-3 lg:h-[calc(100dvh-13rem)] lg:max-h-none lg:min-h-[480px] lg:w-72 lg:shrink-0" aria-label={tr("Тегҳо")}>
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-medium">{tr("Тегҳо")} ({tags.length})</p>
              <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setShowTags(false)} aria-label={tr("Пӯшидани тегҳо")}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <p className="mb-2 text-xs text-muted-foreground">
              {tr("Курсорро ба ҷойи лозима гузоред ва тегро пахш кунед — барнома ба ҷойи он маълумоти воқеиро мегузорад.")}
            </p>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={tr("Ҷустуҷӯи тег")} className="mb-2 h-8 text-sm" />
            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">
              {shownTags.map(([key, label], i) => (
                <button
                  key={key + i}
                  type="button"
                  disabled={!canEdit}
                  onClick={() => insertTag(key)}
                  className="block w-full rounded-md border border-border/60 px-2 py-1.5 text-left hover:bg-muted disabled:opacity-60"
                >
                  <code className="block break-all font-mono text-xs font-semibold text-primary">{`{{${key}}}`}</code>
                  <span className="block text-xs text-muted-foreground">{tr(label)}</span>
                </button>
              ))}
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
