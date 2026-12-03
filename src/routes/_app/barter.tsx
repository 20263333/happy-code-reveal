import { NewBarterButton } from "@/components/new-barter-dialog";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { ArrowLeftRight, Car, Search, TrendingDown, TrendingUp, DollarSign, Eye, Tag, FileText, Calendar, User, Phone, Building2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { SellBarterCarDialog } from "@/components/sell-barter-car-dialog";
import { formatMoney, formatDate } from "@/lib/constants";
import { useAuth } from "@/hooks/use-auth";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/_app/barter")({
  head: () => ({
    meta: [
      { title: "Муомилоти бартерӣ — Binosoz.tj" },
      { name: "description", content: "Муомилоти бартерӣ, мошинҳо дар тавозун, фурӯш ва ҳисоби зарари мошинҳо." },
    ],
  }),
  component: BarterPage,
});

function BarterPage() {
  const { tr } = useT();
  const { companyId, isOwner, isAccountant, isManager } = useAuth();
  const canModify = isOwner || isAccountant || isManager;

  const [search, setSearch] = useState("");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sellingBarter, setSellingBarter] = useState<any | null>(null);
  const [detailsBarter, setDetailsBarter] = useState<any | null>(null);

  const { data: projects = [] } = useQuery({
    queryKey: ["projects-barter-filter", companyId],
    queryFn: async () => {
      if (!companyId) return [];
      const { data } = await supabase.from("projects").select("id, name").eq("company_id", companyId).order("name");
      return data ?? [];
    },
    enabled: !!companyId,
  });

  const { data: rows = [], isLoading, refetch } = useQuery({
    queryKey: ["barter-deals", companyId],
    queryFn: async () => {
      if (!companyId) return [];
      const { data, error } = await (supabase as any)
        .from("barter_deals")
        .select("*, project:projects(id, name), apartment:apartments(id, apartment_number, area)")
        .eq("company_id", companyId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!companyId,
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r: any) => {
      if (selectedProjectId !== "all" && r.project_id !== selectedProjectId) return false;
      if (statusFilter === "in_stock" && r.status === "sold") return false;
      if (statusFilter === "sold" && r.status !== "sold") return false;
      if (statusFilter === "loss" && (r.status !== "sold" || Number(r.loss_amount || 0) <= 0)) return false;

      if (!q) return true;
      return [
        r.client_name,
        r.client_phone,
        r.brand_model,
        r.state_number,
        r.car_vin,
        r.car_owner_name,
        r.project?.name,
        r.apartment?.apartment_number,
      ].filter(Boolean).join(" ").toLowerCase().includes(q);
    });
  }, [rows, search, selectedProjectId, statusFilter]);

  const stats = useMemo(() => {
    const allCars = rows.filter((r: any) => r.asset_type === "car");
    const inStock = allCars.filter((r: any) => r.status !== "sold");
    const soldCars = allCars.filter((r: any) => r.status === "sold");

    const inStockValue = inStock.reduce((s: number, r: any) => s + Number(r.estimated_value || 0), 0);
    const soldTotalCash = soldCars.reduce((s: number, r: any) => s + Number(r.sold_price || 0), 0);
    const totalLoss = soldCars.reduce((s: number, r: any) => s + Number(r.loss_amount || 0), 0);
    const totalProfit = soldCars.reduce((s: number, r: any) => s + Number(r.profit_amount || 0), 0);

    return {
      totalDeals: rows.length,
      inStockCount: inStock.length,
      inStockValue,
      soldCount: soldCars.length,
      soldTotalCash,
      totalLoss,
      totalProfit,
    };
  }, [rows]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Муомилоти бартерӣ"
        subtitle="Мошинҳои қабулшуда, тавозуни мошинҳои мавҷуда, фурӯш ва ҳисоби зарар."
        actions={
          canModify ? (
            <NewBarterButton
              buttonLabel="Новая бартерная сделка"
              onAdded={() => {
                refetch();
              }}
            />
          ) : undefined
        }
      />

      {/* KPI карточкаҳо */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-primary/30 bg-primary/5 p-4 space-y-1">
          <p className="text-xs text-primary font-medium flex items-center gap-1.5">
            <Car className="h-4 w-4" />Мошинҳо дар тавозун (нафурӯхта)
          </p>
          <p className="text-2xl font-bold text-foreground">{stats.inStockCount} <span className="text-sm font-normal text-muted-foreground">адад</span></p>
          <p className="text-xs text-muted-foreground">Арзиш: {formatMoney(stats.inStockValue)}</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <DollarSign className="h-4 w-4" />Мошинҳои фурӯхташуда
          </p>
          <p className="text-2xl font-bold">{stats.soldCount} <span className="text-sm font-normal text-muted-foreground">адад</span></p>
          <p className="text-xs text-muted-foreground">Маблағи нақд: {formatMoney(stats.soldTotalCash)}</p>
        </div>

        <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 space-y-1">
          <p className="text-xs text-destructive font-medium flex items-center gap-1.5">
            <TrendingDown className="h-4 w-4" />Зарари умумии мошинҳо
          </p>
          <p className="text-2xl font-bold text-destructive">−{formatMoney(stats.totalLoss)}</p>
          <p className="text-xs text-muted-foreground">Аз ҳисоби фурӯши арзонтар</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4 space-y-1">
          <p className="text-xs text-muted-foreground flex items-center gap-1.5">
            <ArrowLeftRight className="h-4 w-4" />Ҳамаи муомилоти бартер
          </p>
          <p className="text-2xl font-bold">{stats.totalDeals}</p>
          {stats.totalProfit > 0 && (
            <p className="text-xs text-success">Фоида аз фурӯш: +{formatMoney(stats.totalProfit)}</p>
          )}
        </div>
      </div>

      {/* Филтрҳо ва ҷустуҷӯ */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Ҷустуҷӯ: мошин, гос. рақам, VIN, муштарӣ..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-[210px]">
            <SelectValue placeholder="Ҳолати мошин" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Ҳамаи мошинҳо</SelectItem>
            <SelectItem value="in_stock">Дар тавозун (нафурӯхта)</SelectItem>
            <SelectItem value="sold">Фурӯхташуда</SelectItem>
            <SelectItem value="loss">Фурӯхташуда бо зарар</SelectItem>
          </SelectContent>
        </Select>

        {projects.length > 0 && (
          <Select value={selectedProjectId} onValueChange={setSelectedProjectId}>
            <SelectTrigger className="w-[180px]">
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

      {/* Рӯйхати карточкаҳои бартер */}
      {filtered.length === 0 ? (
        <EmptyState
          icon={Car}
          title={isLoading ? "Боргирӣ..." : "Ҳеҷ муомилаи бартерӣ ёфт нашуд"}
          description="Муомилоти бартерӣ ҳангоми фурӯши хона бо қабули мошин сабт мешаванд."
          action={
            canModify ? (
              <NewBarterButton
                buttonLabel="Новая бартерная сделка"
                onAdded={() => {
                  refetch();
                }}
              />
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filtered.map((r: any) => {
            const isSold = r.status === "sold";
            const acceptedVal = Number(r.estimated_value || 0);
            const soldVal = Number(r.sold_price || 0);
            const lossVal = Number(r.loss_amount || 0);
            const profitVal = Number(r.profit_amount || 0);

            return (
              <div
                key={r.id}
                className={`rounded-xl border bg-card p-4 space-y-3 transition hover:shadow-sm ${
                  isSold && lossVal > 0 ? "border-destructive/30" : "border-border"
                }`}
              >
                {/* Сарлавҳаи карточка */}
                <div className="flex items-start justify-between gap-2 border-b border-border pb-2.5">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-base text-foreground">
                        {r.brand_model || r.asset_name || "Авто"}
                      </span>
                      {r.state_number && (
                        <span className="font-mono text-xs px-2 py-0.5 rounded bg-muted border border-border font-bold">
                          {r.state_number}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {r.project?.name || "—"} · кв. {r.apartment?.apartment_number || "—"}
                    </p>
                  </div>

                  {isSold ? (
                    <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-[11px]">
                      Фурӯхта шуд
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="bg-primary/10 text-primary border-primary/30 text-[11px]">
                      Дар тавозун
                    </Badge>
                  )}
                </div>

                {/* Тафсилоти техникии мошин */}
                <div className="space-y-1 text-xs text-muted-foreground">
                  {r.car_vin && (
                    <div className="flex justify-between">
                      <span>VIN-код:</span>
                      <span className="font-mono text-foreground">{r.car_vin}</span>
                    </div>
                  )}
                  {(r.car_year || r.car_color) && (
                    <div className="flex justify-between">
                      <span>Сол ва ранг:</span>
                      <span className="text-foreground">{r.car_year ? `${r.car_year} с.` : ""} {r.car_color || ""}</span>
                    </div>
                  )}
                  {r.client_name && (
                    <div className="flex justify-between">
                      <span>Муштарӣ:</span>
                      <span className="text-foreground font-medium">{r.client_name}</span>
                    </div>
                  )}
                </div>

                {/* Нархҳо ва натиҷаи молиявӣ */}
                <div className="rounded-lg bg-muted/40 p-2.5 text-xs space-y-1 border border-border">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Арзиши қабул (зачёт):</span>
                    <span className="font-semibold text-foreground">{formatMoney(acceptedVal)}</span>
                  </div>

                  {isSold && (
                    <>
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Нархи фурӯш:</span>
                        <span className="font-semibold">{formatMoney(soldVal)}</span>
                      </div>
                      {lossVal > 0 && (
                        <div className="flex justify-between text-destructive font-bold pt-1 border-t border-border">
                          <span>Зарари мошин:</span>
                          <span>−{formatMoney(lossVal)}</span>
                        </div>
                      )}
                      {profitVal > 0 && (
                        <div className="flex justify-between text-success font-bold pt-1 border-t border-border">
                          <span>Фоида:</span>
                          <span>+{formatMoney(profitVal)}</span>
                        </div>
                      )}
                      {r.sold_date && (
                        <div className="flex justify-between text-[11px] text-muted-foreground pt-0.5">
                          <span>Санаи фурӯш:</span>
                          <span>{formatDate(r.sold_date)}</span>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {/* Тугмаҳои амал */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-xs px-2"
                    onClick={() => setDetailsBarter(r)}
                  >
                    <Eye className="h-3.5 w-3.5 mr-1" />
                    Тафсилот
                  </Button>

                  {canModify && !isSold && (
                    <Button
                      size="sm"
                      className="h-8 text-xs"
                      onClick={() => setSellingBarter(r)}
                    >
                      <Tag className="h-3.5 w-3.5 mr-1" />
                      Фурӯш ва зарар
                    </Button>
                  )}

                  {canModify && isSold && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-8 text-xs text-muted-foreground"
                      onClick={() => setSellingBarter(r)}
                    >
                      Ислоҳи нарх
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Диалоги фурӯши мошин */}
      {sellingBarter && (
        <SellBarterCarDialog
          open={!!sellingBarter}
          onOpenChange={(open) => !open && setSellingBarter(null)}
          barter={sellingBarter}
          onSold={() => {
            setSellingBarter(null);
            refetch();
          }}
        />
      )}

      {/* Диалоги тафсилоти пурра ва техпаспорт */}
      {detailsBarter && (
        <Dialog open={!!detailsBarter} onOpenChange={() => setDetailsBarter(null)}>
          <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <div className="flex items-center gap-2">
                <Car className="h-5 w-5 text-primary" />
                <DialogTitle>
                  {detailsBarter.brand_model || detailsBarter.asset_name || "Авто"} {detailsBarter.state_number ? `(${detailsBarter.state_number})` : ""}
                </DialogTitle>
              </div>
              <DialogDescription>
                Маълумоти пурраи воситаи нақлиёт ва таърихи созиши бартерӣ.
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-4 py-2 text-xs">
              {/* Техпаспорт */}
              <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-2">
                <h4 className="font-semibold text-foreground text-sm">Маълумоти шаҳодатномаи бақайдгирӣ (Техпаспорт)</h4>
                <div className="grid grid-cols-2 gap-2">
                  <div><span className="text-muted-foreground">Тамға ва модел:</span> <p className="font-medium text-foreground">{detailsBarter.brand_model || "—"}</p></div>
                  <div><span className="text-muted-foreground">Рақами қайд (гос. рақам):</span> <p className="font-mono font-medium text-foreground">{detailsBarter.state_number || "—"}</p></div>
                  <div><span className="text-muted-foreground">VIN-код:</span> <p className="font-mono font-medium text-foreground">{detailsBarter.car_vin || "—"}</p></div>
                  <div><span className="text-muted-foreground">Соли барориш:</span> <p className="font-medium text-foreground">{detailsBarter.car_year || "—"}</p></div>
                  <div><span className="text-muted-foreground">Ранг:</span> <p className="font-medium text-foreground">{detailsBarter.car_color || "—"}</p></div>
                  <div><span className="text-muted-foreground">Навъи кузов:</span> <p className="font-medium text-foreground">{detailsBarter.car_body_type || "—"}</p></div>
                  <div><span className="text-muted-foreground">Навъи муҳаррик:</span> <p className="font-medium text-foreground">{detailsBarter.car_engine_type || "—"}</p></div>
                  <div><span className="text-muted-foreground">Соҳиб дар техпаспорт:</span> <p className="font-medium text-foreground">{detailsBarter.car_owner_name || "—"}</p></div>
                  <div className="col-span-2"><span className="text-muted-foreground">Суроға:</span> <p className="font-medium text-foreground">{detailsBarter.car_address || "—"}</p></div>
                  <div><span className="text-muted-foreground">Асоси бақайдгирӣ:</span> <p className="font-medium text-foreground">{detailsBarter.car_registration_reason || "—"}</p></div>
                  <div><span className="text-muted-foreground">Мақомоти додашуда:</span> <p className="font-medium text-foreground">{detailsBarter.car_issued_by || "—"}</p></div>
                  <div><span className="text-muted-foreground">Санаи додашуда:</span> <p className="font-medium text-foreground">{detailsBarter.car_issued_date || "—"}</p></div>
                </div>
              </div>

              {/* Созиши бартер ва муштарӣ */}
              <div className="rounded-lg border border-border bg-card p-3 space-y-2">
                <h4 className="font-semibold text-foreground text-sm">Тафсилоти бартер ва муштарӣ</h4>
                <div className="grid grid-cols-2 gap-2">
                  <div><span className="text-muted-foreground">Муштарӣ:</span> <p className="font-medium text-foreground">{detailsBarter.client_name || "—"}</p></div>
                  <div><span className="text-muted-foreground">Телефон:</span> <p className="font-medium text-foreground">{detailsBarter.client_phone || "—"}</p></div>
                  <div><span className="text-muted-foreground">Лоиҳа:</span> <p className="font-medium text-foreground">{detailsBarter.project?.name || "—"}</p></div>
                  <div><span className="text-muted-foreground">Хонаи ивазшуда:</span> <p className="font-medium text-foreground">кв. {detailsBarter.apartment?.apartment_number || "—"}</p></div>
                  <div><span className="text-muted-foreground">Арзиши қабули мошин:</span> <p className="font-bold text-primary">{formatMoney(detailsBarter.estimated_value)}</p></div>
                  <div><span className="text-muted-foreground">Пардохти иловагии нақдӣ:</span> <p className="font-medium text-foreground">{formatMoney(detailsBarter.cash_paid)}</p></div>
                </div>
              </div>

              {/* Натиҷаи фурӯш */}
              {detailsBarter.status === "sold" && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
                  <h4 className="font-semibold text-foreground text-sm">Маълумоти фурӯши мошин</h4>
                  <div className="grid grid-cols-2 gap-2">
                    <div><span className="text-muted-foreground">Маблағи фурӯхташуда:</span> <p className="font-bold text-foreground">{formatMoney(detailsBarter.sold_price)}</p></div>
                    {Number(detailsBarter.loss_amount || 0) > 0 && (
                      <div><span className="text-muted-foreground">Зарари мошин:</span> <p className="font-bold text-destructive">−{formatMoney(detailsBarter.loss_amount)}</p></div>
                    )}
                    {Number(detailsBarter.profit_amount || 0) > 0 && (
                      <div><span className="text-muted-foreground">Фоида аз фурӯш:</span> <p className="font-bold text-success">+{formatMoney(detailsBarter.profit_amount)}</p></div>
                    )}
                    <div><span className="text-muted-foreground">Санаи фурӯш:</span> <p className="font-medium text-foreground">{formatDate(detailsBarter.sold_date)}</p></div>
                    <div><span className="text-muted-foreground">Харидор:</span> <p className="font-medium text-foreground">{detailsBarter.buyer_name || "—"} {detailsBarter.buyer_phone ? `(${detailsBarter.buyer_phone})` : ""}</p></div>
                  </div>
                  {detailsBarter.sold_notes && (
                    <p className="text-muted-foreground italic pt-1">Эзоҳ: {detailsBarter.sold_notes}</p>
                  )}
                </div>
              )}

              {/* Аксҳо */}
              <div className="flex flex-wrap gap-2 pt-1">
                {detailsBarter.car_photo_url && (
                  <Button asChild variant="outline" size="sm">
                    <a href={detailsBarter.car_photo_url} target="_blank" rel="noopener noreferrer">
                      Акси мошин
                    </a>
                  </Button>
                )}
                {detailsBarter.tech_passport_photo_url && (
                  <Button asChild variant="outline" size="sm">
                    <a href={detailsBarter.tech_passport_photo_url} target="_blank" rel="noopener noreferrer">
                      Сурати техпаспорт
                    </a>
                  </Button>
                )}
                {detailsBarter.photo_url && (
                  <Button asChild variant="outline" size="sm">
                    <a href={detailsBarter.photo_url} target="_blank" rel="noopener noreferrer">
                      Ҳуҷҷат / Сурат
                    </a>
                  </Button>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
