import { useState } from "react";
import { Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CONTRACT_TAGS, RECEIPT_TAGS, EXPENSE_RECEIPT_TAGS } from "@/lib/pdf-templates/template-tags";
import { toast } from "sonner";
import { useT } from "@/lib/i18n";

export function DocumentTemplateTags({ receipt = false }: { receipt?: boolean }) {
  const { tr } = useT();
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [tab, setTab] = useState<"contract" | "receipt" | "expense">("contract");

  const copy = async (key: string) => {
    try {
      await navigator.clipboard.writeText(`{{${key}}}`);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
      toast.success(`{{${key}}} нусха шуд`);
    } catch {
      toast.error(tr("Нусхабардорӣ иҷро нашуд"));
    }
  };

  const currentTags =
    tab === "contract"
      ? CONTRACT_TAGS
      : tab === "receipt"
      ? RECEIPT_TAGS
      : EXPENSE_RECEIPT_TAGS;

  return (
    <details className="mt-4 border-t border-border pt-3">
      <summary className="cursor-pointer text-sm font-medium">
        {tr("Тегҳои шаблон (DOCX)")} ({CONTRACT_TAGS.length + RECEIPT_TAGS.length + EXPENSE_RECEIPT_TAGS.length})
      </summary>

      <div className="mt-3">
        {/* Category buttons */}
        <div className="flex flex-wrap gap-1.5 border-b border-border pb-2.5">
          <Button
            type="button"
            size="sm"
            variant={tab === "contract" ? "default" : "outline"}
            className="h-7 text-xs"
            onClick={() => setTab("contract")}
          >
            Шартнома ва график ({CONTRACT_TAGS.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "receipt" ? "default" : "outline"}
            className="h-7 text-xs"
            onClick={() => setTab("receipt")}
          >
            Чеки пардохт ({RECEIPT_TAGS.length})
          </Button>
          <Button
            type="button"
            size="sm"
            variant={tab === "expense" ? "default" : "outline"}
            className="h-7 text-xs"
            onClick={() => setTab("expense")}
          >
            Чеки расход ({EXPENSE_RECEIPT_TAGS.length})
          </Button>
        </div>

        {/* Tags grid */}
        <div className="mt-2 grid gap-x-6 sm:grid-cols-2">
          {currentTags.map(([key, label], idx) => (
            <div key={key + idx} className="flex min-w-0 items-center justify-between gap-2 border-b border-border/70 py-2">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <span className="text-[11px] font-mono text-muted-foreground w-5">{idx + 1}.</span>
                  <code className="break-all rounded bg-muted/60 px-1 py-0.5 font-mono text-xs text-primary font-semibold">
                    {`{{${key}}}`}
                  </code>
                </div>
                <div className="pl-6 text-xs text-muted-foreground">{tr(label)}</div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0 text-muted-foreground hover:text-foreground"
                title={`${tr("Нусхабардорӣ")} {{${key}}}`}
                aria-label={`${tr("Нусхабардорӣ")} {{${key}}}`}
                onClick={() => copy(key)}
              >
                {copiedKey === key ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </details>
  );
}
