import { createFileRoute, Link } from '@tanstack/react-router';
import { useState } from 'react';
import { Building2, HardHat, CheckCircle2, Clock, RefreshCw } from 'lucide-react';
import { PageHeader, EmptyState, StatCard } from '@/components/page-header';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { StagesPanel } from '@/components/stages-panel';
import { ZhkBlockFilter, useZhkBlockFilter } from '@/components/zhk-block-filter';
import { useWorkProjects, useConstructionRows } from '@/lib/construction-repayment-data';
import { weightedProgress, type ProjectRow } from '@/lib/construction-repayment';
import { useAuth } from '@/hooks/use-auth';
import { useT } from '@/lib/i18n';
import { formatDate } from '@/lib/constants';

export const Route = createFileRoute('/_app/construction')({
  head: () => ({ meta: [{ title: 'Рафти сохтмон — Binosoz.tj' }, { name: 'description', content: 'Блокҳо, марҳилаҳо ва таърихи иҷрои сохтмон дар Binosoz.tj.' }, { property: 'og:title', content: 'Рафти сохтмон — Binosoz.tj' }, { property: 'og:description', content: 'Блокҳо, марҳилаҳо ва таърихи иҷрои сохтмон.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: ConstructionPage,
});
function ConstructionPage() {
  const { companyId, isDirector, isOwner } = useAuth();
  const { tr } = useT();
  const projectsQuery = useWorkProjects(companyId);
  const projects = projectsQuery.data ?? [];
  const rows = useConstructionRows(companyId, projects);
  const [filter, setFilter] = useState({ zhkId: '', blockId: '' });
  const allowed = useZhkBlockFilter(projects, filter);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ProjectRow | null>(null);
  const stages = (rows.data?.stages ?? []).filter(s => !allowed || allowed.has(s.project_id));
  const visible = projects.filter(p => (!allowed || allowed.has(p.id)) && (p.parent_id || !projects.some(b => b.parent_id === p.id) || stages.some(s => s.project_id === p.id))).filter(p => [p.name, ...stages.filter(s => s.project_id === p.id).map(s => s.name)].join(' ').toLowerCase().includes(search.toLowerCase()));
  const updates = (rows.data?.updates ?? []).filter(u => visible.some(p => p.id === u.project_id));
  const loading = projectsQuery.isLoading || rows.isLoading;
  const error = projectsQuery.isError || rows.isError;
  return <div className="min-w-0 space-y-6">
    <PageHeader title={tr('Ход строительства')} actions={<Button size="sm" variant="outline" onClick={() => { void projectsQuery.refetch(); void rows.refetch(); }}><RefreshCw className="mr-2 h-4 w-4" />{tr('Обновить')}</Button>} />
    <div className="flex flex-wrap items-end gap-4"><ZhkBlockFilter projects={projects} value={filter} onChange={setFilter} /><Input className="w-full sm:max-w-xs" aria-label={tr('Поиск блока или этапа')} placeholder={tr('Поиск блока или этапа')} value={search} onChange={e => setSearch(e.target.value)} /></div>
    {error ? <p role="alert" className="text-destructive">{tr('Хатогӣ ҳангоми боркунӣ')}</p> : loading ? <p role="status">{tr('Загрузка…')}</p> : <>
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <StatCard label={tr('Блоки')} value={visible.length} icon={Building2} />
      <StatCard label={tr('Этапы строительства')} value={stages.length} icon={HardHat} />
      <StatCard label={tr('Завершено')} value={stages.filter(s => s.progress >= 100).length} icon={CheckCircle2} accent="success" />
      <StatCard label={tr('В работе')} value={stages.filter(s => s.progress > 0 && s.progress < 100).length} icon={Clock} accent="warning" />
    </div>
    <Tabs defaultValue="blocks"><TabsList><TabsTrigger value="blocks">{tr('По блокам')}</TabsTrigger><TabsTrigger value="history">{tr('Журнал строительства')}</TabsTrigger></TabsList>
    <TabsContent value="blocks" className="mt-5">
      {visible.length === 0 ? <EmptyState icon={Building2} title={tr('Нет доступных блоков')} /> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{visible.map(p => {
        const list = stages.filter(s => s.project_id === p.id); const progress = weightedProgress(list);
        return <article key={p.id} className="min-w-0 rounded-lg border border-border bg-card p-5">
          <div className="flex items-start justify-between gap-3"><h2 className="break-words font-semibold">{p.name}</h2><span className="text-xl font-semibold text-primary">{list.length ? `${progress}%` : '—'}</span></div>
          <Progress value={progress} className="my-4 h-2" />
          <div className="space-y-3">{list.slice(0, 5).map(s => <div key={s.id} className="text-sm"><div className="flex justify-between gap-3"><span className="break-words">{s.name}</span><span>{s.progress}%</span></div><Progress value={s.progress} className="mt-1 h-1" /></div>)}{!list.length && <p className="text-sm text-muted-foreground">{tr('Нет этапов')}</p>}</div>
          <div className="mt-5 flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => setSelected(p)}><HardHat className="mr-2 h-4 w-4" />{tr('Этапы строительства')}</Button><Button size="sm" variant="ghost" asChild><Link to="/projects/$id" params={{ id: p.id }}>{tr('Открыть блок')}</Link></Button></div>
        </article>;
      })}</div>}
    </TabsContent>
    <TabsContent value="history" className="mt-5">{!updates.length ? <EmptyState icon={Clock} title={tr('Нет записей о строительстве')} /> : <div className="divide-y divide-border">{updates.map(u => <div key={u.id} className="flex flex-wrap justify-between gap-3 py-4"><div className="min-w-0"><p className="font-medium">{projects.find(p => p.id === u.project_id)?.name} · {stages.find(s => s.id === u.stage_id)?.name ?? '—'}</p>{u.note && <p className="mt-1 break-words text-sm text-muted-foreground">{u.note}</p>}<p className="mt-1 text-xs text-muted-foreground">{formatDate(u.created_at)}</p></div><span className="font-semibold text-primary">{u.progress}%</span></div>)}</div>}</TabsContent>
    </Tabs>
    </>}
    <Dialog open={!!selected} onOpenChange={open => { if (!open) { setSelected(null); void rows.refetch(); } }}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{selected?.name} · {tr('Этапы строительства')}</DialogTitle></DialogHeader>{selected && <StagesPanel projectId={selected.id} companyId={companyId} canEdit={!isDirector} canDelete={isOwner && !isDirector} />}</DialogContent></Dialog>
  </div>;
}
