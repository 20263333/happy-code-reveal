import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { firstAvailableSaleNumber } from "@/lib/sale-number-rules";

export interface SaleNumberSelectProps {
  projectId: string;
  companyId?: string | null;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function SaleNumberSelect({ projectId, companyId, value, onChange, className }: SaleNumberSelectProps) {
  const { data: used = [] } = useQuery({
    queryKey: ["sale-numbers", projectId, companyId],
    queryFn: async () => {
      let q = (supabase as any).from("sales").select("sale_number").neq("status", "cancelled").order("sale_number");
      if (companyId) {
        q = q.eq("company_id", companyId);
      } else if (projectId) {
        q = q.eq("project_id", projectId);
      } else {
        return [];
      }
      const numbers: number[] = [];
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await q.range(offset, offset + 999);
        if (error) throw error;
        const rows = data ?? [];
        numbers.push(...rows.map((r: any) => Number(r.sale_number)).filter((n: number) => Number.isInteger(n) && n > 0));
        if (rows.length < 1000) break;
      }
      return numbers;
    },
    enabled: !!projectId || !!companyId,
  });

  const usedSet = new Set<number>(used as number[]);
  const maxUsed = (used as number[]).length > 0 ? Math.max(...(used as number[]), 0) : 0;
  const nextAuto = firstAvailableSaleNumber(used);
  const maxRange = Math.max(150, maxUsed + 30, nextAuto + 30);
  const nums = Array.from({ length: maxRange }, (_, i) => i + 1);

  return (
    <Select value={value || "auto"} onValueChange={(v) => onChange(v === "auto" ? "" : v)}>
      <SelectTrigger className={className || "w-full"}>
        <SelectValue placeholder="Автоматӣ" />
      </SelectTrigger>
      <SelectContent className="max-h-[60vh] w-[260px] overflow-y-auto">
        <SelectItem value="auto" className="w-full font-semibold">
          Автоматӣ
        </SelectItem>
        {nums.map((n) => (
          <SelectItem key={n} value={String(n)} disabled={usedSet.has(n)} className="w-full">
            № {n}{usedSet.has(n) ? " — банд аст" : ""}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
