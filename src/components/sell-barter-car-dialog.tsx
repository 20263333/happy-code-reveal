import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Car, DollarSign, TrendingDown, TrendingUp, CheckCircle, AlertCircle } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/constants";
import { sellBarterCarFn } from "@/lib/barter.functions";
import { toast } from "sonner";

export function SellBarterCarDialog({
  open,
  onOpenChange,
  barter,
  onSold,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  barter: any;
  onSold?: () => void;
}) {
  const qc = useQueryClient();
  const sellFn = useServerFn(sellBarterCarFn);

  const acceptedValue = Number(barter?.estimated_value || 0);
  const [soldPrice, setSoldPrice] = useState(barter?.sold_price ? String(barter.sold_price) : "");
  const [soldDate, setSoldDate] = useState(
    barter?.sold_date || new Date().toISOString().slice(0, 10)
  );
  const [buyerName, setBuyerName] = useState(barter?.buyer_name || "");
  const [buyerPhone, setBuyerPhone] = useState(barter?.buyer_phone || "");
  const [soldNotes, setSoldNotes] = useState(barter?.sold_notes || "");

  const soldNum = Number(soldPrice || 0);
  const lossAmount = Math.max(acceptedValue - soldNum, 0);
  const profitAmount = Math.max(soldNum - acceptedValue, 0);

  const sellM = useMutation({
    mutationFn: async () => {
      if (soldNum <= 0) throw new Error("Маблағи фурӯшро ворид намоед");
      return await sellFn({
        data: {
          barter_id: barter.id,
          sold_price: soldNum,
          sold_date: soldDate,
          buyer_name: buyerName.trim() || null,
          buyer_phone: buyerPhone.trim() || null,
          sold_notes: soldNotes.trim() || null,
        },
      });
    },
    onSuccess: (res) => {
      toast.success("Фурӯши мошин бо муваффақият сабт шуд");
      if (res.loss > 0) {
        toast.warning(`Зарари ${formatMoney(res.loss)} дар низоми зарари мошинҳо сабт карда шуд`);
      } else if (res.profit > 0) {
        toast.success(`Фоида аз фурӯш: +${formatMoney(res.profit)}`);
      }
      onOpenChange(false);
      qc.invalidateQueries({ queryKey: ["barter-deals"] });
      qc.invalidateQueries({ queryKey: ["car-damages"] });
      qc.invalidateQueries({ queryKey: ["dashboard_company_stats"] });
      if (onSold) onSold();
    },
    onError: (e: any) => {
      toast.error(e.message || "Хатогӣ ҳангоми сабти фурӯши мошин");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 text-primary">
            <Car className="h-5 w-5" />
            <DialogTitle>Фурӯши мошин ва сабти зарар / фоида</DialogTitle>
          </div>
          <DialogDescription>
            Мошин пас аз фурӯш аз тавозуни мошинҳои мавҷуда хориҷ мешавад ва танҳо пули нақди он мемонад.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Маълумоти мошин */}
          <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Тамға ва модел:</span>
              <span className="font-semibold">{barter?.brand_model || barter?.asset_name || "Авто"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Рақами давлатӣ:</span>
              <span className="font-mono font-medium">{barter?.state_number || "—"}</span>
            </div>
            {barter?.car_vin && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">VIN-код:</span>
                <span className="font-mono">{barter.car_vin}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-muted-foreground">Муштарӣ (кӣ овард):</span>
              <span>{barter?.client_name || "—"}</span>
            </div>
            <div className="flex justify-between border-t border-border pt-1.5 font-semibold text-sm">
              <span>Нархи қабули мошин (Зачёт):</span>
              <span className="text-primary">{formatMoney(acceptedValue)}</span>
            </div>
          </div>

          {/* Нархи фурӯш */}
          <div className="space-y-1.5">
            <Label htmlFor="soldPrice">Маблағи фурӯхташуда (Нархи фурӯш бо сом.) *</Label>
            <Input
              id="soldPrice"
              type="number"
              min="0"
              step="1"
              placeholder="Масалан 90000"
              value={soldPrice}
              onChange={(e) => setSoldPrice(e.target.value)}
            />
          </div>

          {/* Ҳисоби зарар / фоида */}
          {soldNum > 0 && (
            <div
              className={`rounded-lg border p-3 text-xs space-y-1 ${
                lossAmount > 0
                  ? "border-destructive/40 bg-destructive/10"
                  : profitAmount > 0
                  ? "border-success/40 bg-success/10"
                  : "border-border bg-muted/30"
              }`}
            >
              <div className="flex justify-between">
                <span>Арзиши қабул дар бартер:</span>
                <span>{formatMoney(acceptedValue)}</span>
              </div>
              <div className="flex justify-between font-medium">
                <span>Маблағи фурӯхташуда:</span>
                <span>{formatMoney(soldNum)}</span>
              </div>
              <div className="flex justify-between border-t pt-1 text-sm font-bold">
                <span>Натиҷаи молиявӣ:</span>
                {lossAmount > 0 ? (
                  <span className="flex items-center gap-1 text-destructive">
                    <TrendingDown className="h-4 w-4" />
                    Зарар: −{formatMoney(lossAmount)}
                  </span>
                ) : profitAmount > 0 ? (
                  <span className="flex items-center gap-1 text-success">
                    <TrendingUp className="h-4 w-4" />
                    Фоида: +{formatMoney(profitAmount)}
                  </span>
                ) : (
                  <span>Бе зарар (0 сом)</span>
                )}
              </div>
              {lossAmount > 0 && (
                <p className="text-[11px] text-muted-foreground pt-1">
                  Зарари мазкур ({formatMoney(lossAmount)}) ба карточкаи зарари мошинҳо дар Дашборд ва хароҷоти лоиҳа сабт мегардад.
                </p>
              )}
            </div>
          )}

          {/* Санаи фурӯш */}
          <div className="space-y-1.5">
            <Label htmlFor="soldDate">Санаи фурӯш</Label>
            <Input
              id="soldDate"
              type="date"
              value={soldDate}
              onChange={(e) => setSoldDate(e.target.value)}
            />
          </div>

          {/* Харидор */}
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1.5">
              <Label htmlFor="buyerName">Харидори мошин (ихтиёрӣ)</Label>
              <Input
                id="buyerName"
                placeholder="Ному насаб"
                value={buyerName}
                onChange={(e) => setBuyerName(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="buyerPhone">Телефони харидор</Label>
              <Input
                id="buyerPhone"
                placeholder="+992..."
                value={buyerPhone}
                onChange={(e) => setBuyerPhone(e.target.value)}
              />
            </div>
          </div>

          {/* Эзоҳ */}
          <div className="space-y-1.5">
            <Label htmlFor="soldNotes">Эзоҳ (ихтиёрӣ)</Label>
            <Textarea
              id="soldNotes"
              rows={2}
              placeholder="Маълумоти иловагӣ..."
              value={soldNotes}
              onChange={(e) => setSoldNotes(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Инкор
          </Button>
          <Button
            disabled={sellM.isPending || soldNum <= 0}
            onClick={() => sellM.mutate()}
          >
            {sellM.isPending ? "Иҷро шуда истодааст..." : "Сабти фурӯш"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
