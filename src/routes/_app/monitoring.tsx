import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BlockMonitoring } from "@/components/block-monitoring";
import { PageHeader } from "@/components/page-header";
import { ZhkBlockFilter, useZhkBlockFilter, type ZhkBlockValue } from "@/components/zhk-block-filter";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { useT } from "@/lib/i18n";

export const Route = createFileRoute("/_app/monitoring")({
  head: () => ({
    meta: [
      { title: "Мониторинги блокҳо — Binosoz.tj" },
      { name: "description", content: "Мониторинги блокҳо, рафти сохтмон ва пардохту хароҷоти моҳонаи ширкат." },
      { property: "og:title", content: "Мониторинги блокҳо — Binosoz.tj" },
      { property: "og:description", content: "Мониторинги блокҳо, рафти сохтмон ва пардохту хароҷоти моҳонаи ширкат." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MonitoringPage,
});

function MonitoringPage() {
  const { companyId } = useAuth();
  const { tr } = useT();
  const [filter, setFilter] = useState<ZhkBlockValue>({ zhkId: "", blockId: "" });
  const { data: projects = [], isError } = useQuery({
    queryKey: ["dashboard-projects", companyId],
    enabled: !!companyId,
    queryFn: async () => {
      if (!companyId) return [];
      const { data, error } = await supabase.from("projects")
        .select("id, name, parent_id").eq("company_id", companyId).order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
  const projectIds = useZhkBlockFilter(projects, filter);

  return <div className="min-w-0 space-y-6">
    <PageHeader title={tr("Мониторинг")} />
    {isError
      ? <p role="alert" className="text-sm text-destructive">{tr("Хатогӣ ҳангоми боркунӣ")}</p>
      : <ZhkBlockFilter projects={projects} value={filter} onChange={setFilter} />}
    <BlockMonitoring companyId={companyId} projectIds={projectIds} />
  </div>;
}