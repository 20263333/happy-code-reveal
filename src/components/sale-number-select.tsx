import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export interface SaleNumberSelectProps {
  projectId: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function SaleNumberSelect({ projectId, value, onChange, className }: SaleNumberSelectProps) {
  const { data: used = [] } = useQuery({
    queryKey: ["sale-numbers", projectId],
    queryFn: async () => {
      if (!projectId) return [];
      const { data } = await (supabase as any)
        .from("sales")
        .select("sale_number")
        .eq("project_id", projectId);
      return (data ?? []).map((r: any) => Number(r.sale_number)).filter((n: number) => Number.isFinite(n));
    },
    enabled: !!projectId,
  });

  const usedSet = new Set<number>(used as number[]);
  const nums = Array.from({ length: 200 }, (_, i) => i + 1);

  return (
    <Select value={value || "auto"} onValueChange={(v) => onChange(v === "auto" ? "" : v)}>
      <SelectTrigger className={className}><SelectValue placeholder="Автоматӣ" /></SelectTrigger>
      <SelectContent className="max-h-[60vh] w-[220px] overflow-y-auto">
        <SelectItem value="auto" className="w-full">Автоматӣ</SelectItem>
        <div className="flex flex-col">
          {nums.map((n) => (
            <SelectItem key={n} value={String(n)} disabled={usedSet.has(n)} className="w-full">
              №{n}{usedSet.has(n) ? " — истифода шудааст" : ""}
            </SelectItem>
          ))}
        </div>
      </SelectContent>
    </Select>
  );
}
