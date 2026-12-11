import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { pages, soft } from "./construction-repayment-data";
import {
  elementInput,
  trackedStatus,
  type ElementRecord,
  type DeliveryRecord,
  type LevelRecord,
  type RateRecord,
  type PayoutRecord,
} from "./construction-detail";
export function useConstructionDetail(projectId: string, enabled: boolean, withMoney: boolean) {
  return useQuery({
    queryKey: ["construction-detail", projectId, withMoney],
    enabled,
    queryFn: async () => {
      const [elements, levels, deliveries] = await Promise.all([
        soft("element register", async () => {
          const rows = await pages((from, to) =>
            supabase
              .from("construction_elements")
              .select("*")
              .eq("project_id", projectId)
              .order("element_key")
              .range(from, to),
          );
          return rows.map((row) => elementInput.parse(row));
        }),
        soft("level names", () =>
          pages<LevelRecord>((from, to) =>
            supabase
              .from("construction_levels")
              .select("*")
              .eq("project_id", projectId)
              .order("level")
              .range(from, to),
          ),
        ),
        soft("deliveries", () =>
          pages<DeliveryRecord>((from, to) =>
            supabase
              .from("construction_deliveries")
              .select("*")
              .eq("project_id", projectId)
              .order("delivery_date", { ascending: false })
              .order("id")
              .range(from, to),
          ),
        ),
      ]);
      const [rates, payouts] = withMoney
        ? await Promise.all([
            soft("floor rates", () =>
              pages<RateRecord>((from, to) =>
                supabase
                  .from("construction_rates")
                  .select("*")
                  .eq("project_id", projectId)
                  .order("level")
                  .range(from, to),
              ),
            ),
            soft("floor payouts", () =>
              pages<PayoutRecord>((from, to) =>
                supabase
                  .from("construction_payouts")
                  .select("*")
                  .eq("project_id", projectId)
                  .order("payment_date", { ascending: false })
                  .order("id")
                  .range(from, to),
              ),
            ),
          ])
        : [null, null];
      return { elements, levels, deliveries, rates, payouts };
    },
  });
}
export type ConstructionDetailData = NonNullable<ReturnType<typeof useConstructionDetail>["data"]>;
export function effectiveElements(
  rows: ElementRecord[],
  marks: Record<string, string> | null | undefined,
): ElementRecord[] {
  return rows.map((row) => ({ ...row, status: trackedStatus(row, marks) }));
}
