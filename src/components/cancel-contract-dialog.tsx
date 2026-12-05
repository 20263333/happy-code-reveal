import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Ban, Upload, AlertTriangle, FileText, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatMoney } from "@/lib/constants";
import { cancelContractFn } from "@/lib/cancelled-contracts.functions";
import { toast } from "sonner";

export function CancelContractDialog({
  open,
  onOpenChange,
  sale,
  customer,
  onCancelled,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sale: any;
  customer: any;
  onCancelled?: () => void;
}) {
  const qc = useQueryClient();
  const cancelFn = useServerFn(cancelContractFn);

  const [penalty, setPenalty] = useState("");
  const [reason, setReason] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const paidAmount = Number(sale?.paid_amount || 0);
  const fullPrice = Number(sale?.full_price || 0);
  const penaltyNum = Math.min(Math.max(Number(penalty || 0), 0), paidAmount);
  const refundAmount = Math.max(paidAmount - penaltyNum, 0);

  const cancelM = useMutation({
    mutationFn: async () => {
      let receiptUrl: string | null = null;
      if (file) {
        setUploading(true);
        const ext = file.name.split(".").pop() || "jpg";
        const path = `receipts/${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
        const { data: upData, error: upErr } = await supabase.storage
          .from("customer-docs")
          .upload(path, file, { upsert: true });

        if (!upErr && upData) {
          const { data: pub } = supabase.storage.from("customer-docs").getPublicUrl(upData.path);
          receiptUrl = pub?.publicUrl || upData.path;
        }
        setUploading(false);
      }

      return await cancelFn({
        data: {
          sale_id: sale.id,
          penalty_amount: penaltyNum,
          receipt_photo_url: receiptUrl,
          reason: reason.trim() || null,
        },
      });
    },
    onSuccess: (res) => {
      toast.success("Шартнома қатъ шуд ва ба архив гузаронида шуд");
      if (res.refund > 0) {
        toast.info(`Маблағи ${formatMoney(res.refund)} ба таври худкор дар Хароҷот (Расход) сабт шуд`);
      }
      onOpenChange(false);
      setPenalty("");
      setReason("");
      setFile(null);
      // Invalidate queries
      qc.invalidateQueries({ queryKey: ["customers"] });
      qc.invalidateQueries({ queryKey: ["sale-numbers"] });
      qc.invalidateQueries({ queryKey: ["cancelled-contracts"] });
      qc.invalidateQueries({ queryKey: ["expenses"] });
      qc.invalidateQueries({ queryKey: ["upcoming-schedule"] });
      qc.invalidateQueries({ queryKey: ["floors"] });
      qc.invalidateQueries({ queryKey: ["project-sales"] });
      qc.invalidateQueries({ queryKey: ["dashboard_company_stats"] });
      if (onCancelled) onCancelled();
    },
    onError: (e: any) => {
      setUploading(false);
      toast.error(e.message || "Хатогӣ ҳангоми қатъи шартнома");
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 text-destructive">
            <Ban className="h-5 w-5" />
            <DialogTitle className="text-destructive">Қатъи шартнома (Расторжение)</DialogTitle>
          </div>
          <DialogDescription>
            Шартнома қатъ мешавад, хона озод мегардад ва боқимондаи маблағ аз хазина ба хароҷот (расход) мешинад.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Маълумоти шартнома ва муштарӣ */}
          <div className="rounded-lg border border-border bg-muted/40 p-3 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Муштарӣ:</span>
              <span className="font-semibold text-foreground">{customer?.fullname || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Телефон:</span>
              <span>{customer?.phone || "—"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Лоиҳа ва хона:</span>
              <span>{sale?.apartment?.project?.name} · кв. {sale?.apartment?.apartment_number}{sale?.apartment?.area ? ` (${sale.apartment.area} м²)` : ""}</span>
            </div>
            {sale?.sale_number && (
              <div className="flex justify-between">
                <span className="text-muted-foreground">Рақами шартнома:</span>
                <span className="font-semibold">№ {sale.sale_number}</span>
              </div>
            )}
            <div className="flex justify-between border-t border-border pt-1.5 font-medium">
              <span>Нархи шартнома:</span>
              <span>{formatMoney(fullPrice)}</span>
            </div>
            <div className="flex justify-between text-success font-medium">
              <span>Пардохт шудааст (Приход):</span>
              <span>{formatMoney(paidAmount)}</span>
            </div>
          </div>

          {/* Майдони ворид кардани ҷарима */}
          <div className="space-y-1.5">
            <Label htmlFor="penalty">Маблағи ҷарима / Штраф (сом.)</Label>
            <Input
              id="penalty"
              type="number"
              min="0"
              max={paidAmount}
              step="1"
              placeholder="0"
              value={penalty}
              onChange={(e) => setPenalty(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Маблағе, ки ширкат ҳамчун ҷарима нигоҳ медорад (аз маблағи пардохтшуда тарҳ мешавад).
            </p>
          </div>

          {/* Ҳисоби мустақим */}
          <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs space-y-1">
            <div className="flex justify-between">
              <span>Пардохти муштарӣ:</span>
              <span className="font-semibold">{formatMoney(paidAmount)}</span>
            </div>
            <div className="flex justify-between text-destructive">
              <span>Ҷарима (даромади ширкат):</span>
              <span className="font-semibold">− {formatMoney(penaltyNum)}</span>
            </div>
            <div className="flex justify-between text-base font-bold text-foreground border-t border-warning/30 pt-1">
              <span>Баргардонидани маблағ (Расход):</span>
              <span className="text-destructive">{formatMoney(refundAmount)}</span>
            </div>
            <p className="text-[11px] text-muted-foreground pt-1">
              Маблағи <b>{formatMoney(refundAmount)}</b> ба таври худкор ба бахши <b>Хароҷот (Расход)</b> бо тарзи нақд аз Касса ҳамчун «Қатъи шартнома» сабт карда мешавад.
            </p>
          </div>

          {/* Сурати забонхат */}
          <div className="space-y-1.5">
            <Label htmlFor="receiptFile">Сурати забонхат / Аризаи қатъ (ихтиёрӣ)</Label>
            <Input
              id="receiptFile"
              type="file"
              accept="image/*,.pdf"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
            <p className="text-xs text-muted-foreground">
              Акси забонхати хаттӣ ё аризаи гирифташудаи муштарӣ барои архив.
            </p>
          </div>

          {/* Сабаби қатъ */}
          <div className="space-y-1.5">
            <Label htmlFor="cancelReason">Сабаби қатъи шартнома (ихтиёрӣ)</Label>
            <Textarea
              id="cancelReason"
              rows={2}
              placeholder="Сабаби қатъ..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Инкор
          </Button>
          <Button
            variant="destructive"
            disabled={cancelM.isPending || uploading}
            onClick={() => cancelM.mutate()}
          >
            {cancelM.isPending ? "Иҷро шуда истодааст..." : "Тасдиқи қатъи шартнома"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
