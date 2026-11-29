import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { Ban, Search, FileText, Image as ImageIcon, Printer, Download, Calendar, ArrowDownLeft, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatMoney, formatDate } from "@/lib/constants";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/_app/cancelled-contracts")({
  head: () => ({
    meta: [
      { title: "Шартномаҳои қатъшуда — Binosoz.tj" },
      { name: "description", content: "Архиви шартномаҳои қатъшуда, ҷаримаҳо ва маблағҳои баргардонидашуда." },
    ],
  }),
  component: CancelledContractsPage,
});

function CancelledContractsPage() {
  const { tr } = useT();
  const { companyId } = useAuth();
  const [search, setSearch] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
  const [viewPhoto, setViewPhoto] = useState<string | null>(null);

  // Лоиҳаҳо барои филтр
  const { data: projects = [] } = useQuery({
    queryKey: ["projects-cancelled-filter", companyId],
    queryFn: async () => {
      if (!companyId) return [];
      const { data } = await supabase.from("projects").select("id, name").eq("company_id", companyId).order("name");
      return data ?? [];
    },
    enabled: !!companyId,
  });

  // Шартномаҳои қатъшуда
  const { data: records = [], isLoading } = useQuery({
    queryKey: ["cancelled-contracts", companyId],
    queryFn: async () => {
      if (!companyId) return [];
      const { data, error } = await (supabase as any)
        .from("cancelled_contracts")
        .select("*, project:projects(id, name)")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!companyId,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return records.filter((r: any) => {
      if (selectedProjectId !== "all" && r.project_id !== selectedProjectId) return false;
      if (!q) return true;
      return [
        r.customer_name,
        r.customer_phone,
        r.apartment_number,
        r.project?.name,
        r.reason,
      ].filter(Boolean).join(" ").toLowerCase().includes(q);
    });
  }, [records, search, selectedProjectId]);

  const stats = useMemo(() => {
    const totalCount = filtered.length;
    const totalFullPrice = filtered.reduce((s: number, r: any) => s + Number(r.full_price || 0), 0);
    const totalPaid = filtered.reduce((s: number, r: any) => s + Number(r.paid_amount || 0), 0);
    const totalPenalty = filtered.reduce((s: number, r: any) => s + Number(r.penalty_amount || 0), 0);
    const totalRefund = filtered.reduce((s: number, r: any) => s + Number(r.refund_amount || 0), 0);
    return { totalCount, totalFullPrice, totalPaid, totalPenalty, totalRefund };
  }, [filtered]);

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Шартномаҳои қатъшуда"
        subtitle="Архиви шартномаҳои қатъшуда, ҳисоби ҷарима ва маблағҳои баргардонидашуда аз хазина."
        actions={
          <Button variant="outline" size="sm" onClick={handlePrint}>
            <Printer className="mr-2 h-4 w-4" />Чоп
          </Button>
        }
      />

      {/* KPI карточкаҳо */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Шартномаҳои қатъшуда</p>
          <p className="text-2xl font-bold">{stats.totalCount}</p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <p className="text-xs text-muted-foreground">Маблағи умумии шартномаҳо</p>
          <p className="text-xl font-bold">{formatMoney(stats.totalFullPrice)}</p>
        </div>
        <div className="rounded-xl border border-success/30 bg-success/5 p-4 space-y-1">
          <p className="text-xs text-success font-medium">Ҷаримаи гирифташуда (даромад)</p>
          <p className="text-xl font-bold text-success">{formatMoney(stats.totalPenalty)}</p>
        </div>
        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-1">
          <p className="text-xs text-destructive font-medium">Баргардонида шуд (хароҷот)</p>
          <p className="text-xl font-bold text-destructive">{formatMoney(stats.totalRefund)}</p>
        </div>
      </div>

      {/* Филтрҳо ва ҷустуҷӯ */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Ҷустуҷӯ аз рӯи ном, телефон, квартира..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {projects.length > 0 && (
          <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
            <SelectTrigger className="w-[200px]">
              <SelectValue placeholder="Ҳамаи лоиҳаҳо" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Ҳамаи лоиҳаҳо</SelectItem>
              {projects.map((p: any) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      {/* Рӯйхат */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={Ban}
          title={isLoading ? "Боргирӣ..." : "Ҳеҷ шартномаи қатъшуда ёфт нашуд"}
          description="Шартномаҳои қатъшуда дар ин ҷо ҳамчун архив бо маълумоти ҷарима ва забонхат сабт мешаванд."
        />
      ) : (
        <div className="space-y-3">
          {filtered.map((r: any) => (
            <div
              key={r.id}
              className="rounded-xl border border-border bg-card p-4 transition hover:border-primary/40 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border pb-2.5">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-base text-foreground">{r.customer_name || "Бе ном"}</span>
                    <Badge variant="destructive" className="text-[10px]">Қатъшуда</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {r.customer_phone || "Тел нест"} · {r.project?.name || "—"} · хонаи № {r.apartment_number || "—"}
                  </p>
                </div>
                <div className="text-right text-xs text-muted-foreground">
                  <div className="flex items-center gap-1 justify-end">
                    <Calendar className="h-3.5 w-3.5" />
                    <span>{formatDate(r.created_at)}</span>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <div className="rounded-lg bg-muted/40 p-2 space-y-0.5">
                  <span className="text-muted-foreground">Нархи шартнома:</span>
                  <p className="font-semibold">{formatMoney(r.full_price)}</p>
                </div>
                <div className="rounded-lg bg-muted/40 p-2 space-y-0.5">
                  <span className="text-muted-foreground">Пардохт шуда буд:</span>
                  <p className="font-semibold">{formatMoney(r.paid_amount)}</p>
                </div>
                <div className="rounded-lg bg-success/10 border border-success/20 p-2 space-y-0.5">
                  <span className="text-success font-medium">Ҷарима (даромад):</span>
                  <p className="font-bold text-success">+{formatMoney(r.penalty_amount)}</p>
                </div>
                <div className="rounded-lg bg-destructive/10 border border-destructive/20 p-2 space-y-0.5">
                  <span className="text-destructive font-medium">Баргардонида шуд (расход):</span>
                  <p className="font-bold text-destructive">−{formatMoney(r.refund_amount)}</p>
                </div>
              </div>

              {r.reason && (
                <p className="text-xs text-muted-foreground bg-muted/20 rounded p-2 italic">
                  Сабаб: {r.reason}
                </p>
              )}

              {r.receipt_photo_url && (
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setViewPhoto(r.receipt_photo_url)}
                  >
                    <ImageIcon className="h-3.5 w-3.5 mr-1" />
                    Дидани забонхат / сурат
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Модал барои дидани забонхат */}
      {viewPhoto && (
        <Dialog open={!!viewPhoto} onOpenChange={() => setViewPhoto(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Забонхати қатъи шартнома</DialogTitle>
            </DialogHeader>
            <div className="flex justify-center p-2">
              <img
                src={viewPhoto}
                alt="Забонхат"
                className="max-h-[75vh] w-auto rounded-lg object-contain shadow"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button asChild variant="outline" size="sm">
                <a href={viewPhoto} target="_blank" rel="noopener noreferrer">
                  <Download className="mr-1.5 h-4 w-4" />Боргирӣ
                </a>
              </Button>
              <Button size="sm" onClick={() => setViewPhoto(null)}>
                Маҳкам кардан
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
