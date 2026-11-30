import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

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
      let q = (supabase as any).from("sales").select("sale_number");
      if (companyId) {
        q = q.eq("company_id", companyId);
      } else if (projectId) {
        q = q.eq("project_id", projectId);
      } else {
        return [];
      }
      const { data } = await q;
      return (data ?? []).map((r: any) => Number(r.sale_number)).filter((n: number) => Number.isFinite(n) && n > 0);
    },
    enabled: !!projectId || !!companyId,
  });

  const usedSet = new Set<number>(used as number[]);
  const maxUsed = (used as number[]).length > 0 ? Math.max(...(used as number[]), 0) : 0;
  const nextAuto = maxUsed + 1;
  const maxRange = Math.max(200, nextAuto + 50);
  const nums = Array.from({ length: maxRange }, (_, i) => i + 1);

  return (
    <Select value={value || "auto"} onValueChange={(v) => onChange(v === "auto" ? "" : v)}>
      <SelectTrigger className={className}>
        <SelectValue placeholder={`Автоматӣ (№ ${nextAuto})`} />
      </SelectTrigger>
      <SelectContent className="max-h-[60vh] w-[240px] overflow-y-auto">
        <SelectItem value="auto" className="w-full font-semibold">
          Автоматӣ (№ {nextAuto})
        </SelectItem>
        <div className="flex flex-col">
          {nums.map((n) => (
            <SelectItem key={n} value={String(n)} disabled={usedSet.has(n)} className="w-full">
              № {n}{usedSet.has(n) ? " — банд аст" : ""}
            </SelectItem>
          ))}
        </div>
      </SelectContent>
    </Select>
  );
}
