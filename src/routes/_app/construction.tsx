import { createFileRoute, Link } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { ChevronDown, HardHat, Images, RefreshCw, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { StagesPanel } from '@/components/stages-panel';
import { frameByFloor } from '@/lib/monitoring-3d-model';
import { Construction3D } from '@/components/construction-3d';
import { ConstructionGallery } from '@/components/construction-gallery';
import { ZhkBlockFilter, useZhkBlockFilter } from '@/components/zhk-block-filter';
import { useWorkProjects, useConstructionRows, useConstructionSite } from '@/lib/construction-repayment-data';
import { blockStatus, DEFAULT_STAGES, exactProgress, siteMoney, type ProjectRow, type StageRow } from '@/lib/construction-repayment';
import { frameStages, PIT_STAGES, stageShare, WALL_STAGES, weightedProgress } from '@/lib/block-monitoring';
import { computeAllowedPages } from '@/lib/app-pages';
import { EXPENSE_CATEGORIES } from '@/lib/constants';
import { useAuth } from '@/hooks/use-auth';
import { usePrefs } from '@/lib/preferences';
import { useT } from '@/lib/i18n';
import { markWalls } from '@/lib/wall-marks.functions';
import { rememberMarks } from '@/lib/wall-marks-cache';
import { applyWallMarks, type MarkRequest, type WallMarks } from '@/lib/wall-marks';

export const Route = createFileRoute('/_app/construction')({
  head: () => ({ meta: [{ title: 'Рафти сохтмон — Binosoz.tj' }, { name: 'description', content: 'Блокҳо, марҳилаҳо ва таърихи иҷрои сохтмон дар Binosoz.tj.' }, { property: 'og:title', content: 'Рафти сохтмон — Binosoz.tj' }, { property: 'og:description', content: 'Блокҳо, марҳилаҳо ва таърихи иҷрои сохтмон.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' }] }),
  component: ConstructionPage,
});

const percent = (value: number) => `${value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`;
/** The stage that stands for the poured frame; its row opens into the floors. */
const FRAME_STAGE = /монолит|каркас|бетон|скелет/i;
const eyebrow = 'text-[11px] font-bold uppercase tracking-[0.14em] text-primary';

/** Progress ring with a ticked outer rim. */
function Ring({ value }: { value: number }) {
  const r = 42; const length = 2 * Math.PI * r;
  return <div className="relative h-10 w-10 shrink-0">
    <svg viewBox="0 0 104 104" className="h-full w-full -rotate-90" aria-hidden="true">
      <circle cx="52" cy="52" r="50" fill="none" strokeWidth="2" strokeDasharray="1 3.2" className="stroke-primary/40" />
      <circle cx="52" cy="52" r={r} fill="none" strokeWidth="6" className="stroke-primary/20" />
      <circle cx="52" cy="52" r={r} fill="none" strokeWidth="6" strokeDasharray={`${length * Math.min(100, value) / 100} ${length}`} className="stroke-primary" />
    </svg>
    <strong className="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums text-primary">{percent(value)}</strong>
  </div>;
}

function ConstructionPage() {
  const { companyId, isDirector, isOwner, isPlatformAdmin, department, extraPages, deniedPages } = useAuth();
  const { tr, t } = useT();
  const { formatMoney } = usePrefs();
  // Money and the warehouse link follow the pages this person may already open, so this view shows nothing new to them.
  const pagesAllowed = computeAllowedPages(department, extraPages, deniedPages);
  const full = isOwner || isDirector || isPlatformAdmin;
  const withMoney = full || pagesAllowed.has('/expenses');
  const withWarehouse = full || pagesAllowed.has('/warehouse');
  const projectsQuery = useWorkProjects(companyId);
  const projects = projectsQuery.data ?? [];
  const rows = useConstructionRows(companyId, projects);
  const site = useConstructionSite(companyId, projects, withMoney);
  const [filter, setFilter] = useState({ zhkId: '', blockId: '' });
  const allowed = useZhkBlockFilter(projects, filter);
  const [selected, setSelected] = useState<ProjectRow | null>(null);
  const [gallery, setGallery] = useState<ProjectRow | null>(null);
  const stages = rows.data?.stages ?? [];
  const stagesOf = (id: string) => stages.filter(s => s.project_id === id);
  // A ЖК that has blocks is only a folder; it is listed itself only when stages were recorded on it directly.
  const visible = projects.filter(p => (!allowed || allowed.has(p.id)) && (p.parent_id || !projects.some(b => b.parent_id === p.id) || stagesOf(p.id).length > 0));
  const loading = projectsQuery.isLoading || rows.isLoading;
  const error = projectsQuery.isError || rows.isError;
  const title = projects.find(p => p.id === filter.zhkId)?.name ?? tr('Все объекты');
  const floors = site.data?.floors;
  // Walls marked in this visit show at once; saves go one after another so two quick clicks cannot overwrite each other.
  const saveMarks = useServerFn(markWalls);
  const client = useQueryClient();
  const [marked, setMarked] = useState<Record<string, WallMarks>>({});
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const savedMarks = site.data?.marks;
  const onMark = isOwner && savedMarks ? (request: MarkRequest) => {
    setMarked(previous => ({ ...previous, [request.blockId]: applyWallMarks(previous[request.blockId] ?? savedMarks[request.blockId] ?? null, request.add, request.remove, new Date().toISOString().slice(0, 10)) }));
    queue.current = queue.current.then(() => saveMarks({ data: { project_id: request.blockId, add: request.add, remove: request.remove } })).then(() => rememberMarks(client, request, new Date().toISOString().slice(0, 10))).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : tr('Не удалось сохранить отметку'));
      setMarked(({ [request.blockId]: _dropped, ...rest }) => rest);
      void site.refetch();
    });
  } : undefined;
  const models = floors ? visible.map(p => {
    const list = stagesOf(p.id).map(s => ({ id: s.id, project_id: s.project_id, name: s.name, progress: s.progress, weight: Number(s.weight ?? 1), updated_at: '' }));
    return { id: p.id, name: p.name, floors: floors[p.id] ?? 0, units: 0, outline: site.data?.outlines?.[p.id] ?? null, position: site.data?.placements?.[p.id] ?? null, progress: weightedProgress(frameStages(list)), pit: stageShare(list, PIT_STAGES), walls: stageShare(list, WALL_STAGES), marks: marked[p.id] ?? savedMarks?.[p.id] ?? null };
  }) : null;
  // The poured frame floor by floor, from the same model the picture is drawn from.
  const frameFloors = (id: string) => {
    const model = models?.find(item => item.id === id);
    const floors = model ? frameByFloor(model) : [];
    if (!floors.length) return null;
    const ready = floors.filter(floor => floor.total > 0 && floor.done === floor.total).length;
    return <details className="relative z-20 mt-1 rounded-md bg-muted/40 px-2 py-1" data-testid="frame-floors">
      <summary className="cursor-pointer select-none text-[11px] leading-4 text-muted-foreground">{tr('По этажам')}: <strong className="tabular-nums text-foreground">{ready} / {floors.length}</strong></summary>
      <ul className="mt-1 space-y-0.5">{floors.map((floor, i) => {
        const share = floor.total ? floor.done / floor.total * 100 : 0;
        return <li key={i} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 text-[11px] leading-4">
          <span className="tabular-nums text-muted-foreground">{i + 1} {tr('этаж')}</span>
          <span className="h-0.5 overflow-hidden rounded-full bg-primary/15"><span className="block h-full rounded-full bg-primary" style={{ width: `${share}%` }} /></span>
          <strong className="tabular-nums text-primary">{percent(share)}</strong>
        </li>;
      })}</ul>
    </details>;
  };
  const money = site.data?.expenses ? siteMoney(site.data.expenses, visible.map(p => p.id)) : null;
  const spent = new Map(money?.blocks.map(b => [b.id, b.amount]));
  const stock = (site.data?.stock ?? null)?.map(item => ({ ...item, value: Number(item.quantity) * Number(item.unit_price) })).filter(item => item.value > 0).sort((a, b) => b.value - a.value) ?? null;
  const stockTotal = stock?.reduce((sum, item) => sum + item.value, 0) ?? 0;
  const category = (value: string) => { const found = EXPENSE_CATEGORIES.find(c => c.value === value); return found ? t(found.labelKey) : value; };
  const refresh = () => { void projectsQuery.refetch(); void rows.refetch(); void site.refetch(); };
  const row = 'flex items-baseline justify-between gap-3 border-b border-border/70 px-3.5 py-2.5 text-sm';

  return <div className="min-w-0 space-y-5">
    <header className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
      <div className="min-w-0">
        <p className={eyebrow}>{tr('Ход строительства')}</p>
        <h1 className="mt-2 break-words font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
      </div>
      <nav aria-label={tr('Ход строительства')} className="flex flex-wrap items-center gap-2">
        {withWarehouse && <Button size="sm" variant="outline" asChild><Link to="/warehouse"><Truck className="mr-2 h-4 w-4" />{tr('Приёмка материалов')}</Link></Button>}
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button size="sm" variant="outline" disabled={!visible.length}><Images className="mr-2 h-4 w-4" />{tr('Галерея')}<ChevronDown className="ml-1.5 h-3.5 w-3.5 opacity-60" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end" aria-label={tr('Галерея: выберите блок')} className="max-h-72 overflow-y-auto">{visible.map(p => <DropdownMenuItem key={p.id} onSelect={() => setGallery(p)}>{p.name}</DropdownMenuItem>)}</DropdownMenuContent>
        </DropdownMenu>
        <Button size="icon" variant="outline" className="h-9 w-9" aria-label={tr('Обновить')} title={tr('Обновить')} onClick={refresh}><RefreshCw className="h-4 w-4" /></Button>
      </nav>
    </header>
    <ZhkBlockFilter projects={projects} value={filter} onChange={setFilter} />

    {error ? <p role="alert" className="text-destructive">{tr('Хатогӣ ҳангоми боркунӣ')}</p> : loading ? <p role="status">{tr('Загрузка…')}</p> : !visible.length ? <p className="rounded-2xl border border-border bg-card p-8 text-center text-muted-foreground">{tr('Нет доступных блоков')}</p> : <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,300px),1fr))] items-start gap-3">{visible.map(p => {
        const list: StageRow[] = stagesOf(p.id);
        const status = blockStatus(list);
        return <article key={p.id} className="relative isolate flex w-full min-w-0 max-w-[340px] flex-col rounded-lg border border-border bg-card p-3">
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <h2 className="break-words text-sm font-bold"><Link to="/construction/$id" params={{ id: p.id }} className="hover:underline after:absolute after:inset-0 after:z-10 after:cursor-pointer after:rounded-lg focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-offset-2">{p.name}</Link></h2>
            <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-medium ${status === 'progress' ? 'border-warning/50 bg-warning/15 text-warning-foreground' : status === 'done' ? 'border-success/50 bg-success/15 text-success' : 'border-border bg-muted text-muted-foreground'}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${status === 'progress' ? 'bg-warning' : status === 'done' ? 'bg-success' : 'bg-muted-foreground'}`} />{tr(status === 'progress' ? 'В процессе' : status === 'done' ? 'Завершено' : 'Не начато')}
            </span>
          </div>
          <div className="mt-1 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <h3 className={eyebrow}>{tr('Общий прогресс')}</h3>
              <Ring value={exactProgress(list)} />
            </div>
            <div className="min-w-0">
              <h3 className={eyebrow}>{tr('Выполнение работ')}</h3>
              {list.length ? <ul className="mt-1 space-y-1">{list.map(s => <li key={s.id}>
                <div className="flex items-baseline justify-between gap-2 text-xs leading-4"><span className="min-w-0 break-words">{s.name}</span><strong className="shrink-0 font-bold tabular-nums text-primary">{percent(Math.min(100, Math.max(0, Number(s.progress) || 0)))}</strong></div>
                <div className="mt-0.5 h-0.5 overflow-hidden rounded-full bg-primary/15"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, Number(s.progress) || 0))}%` }} /></div>
                {s.id === list.find(item => FRAME_STAGE.test(item.name))?.id ? frameFloors(p.id) : null}
              </li>)}</ul> : <>
                <ul className="mt-1 space-y-1" data-testid="default-stages">{DEFAULT_STAGES.map(name => <li key={name}>
                  <div className="flex items-baseline justify-between gap-2 text-xs leading-4"><span className="min-w-0 break-words">{name}</span><strong className="shrink-0 font-bold tabular-nums text-primary">0%</strong></div>
                  <div className="mt-0.5 h-0.5 rounded-full bg-primary/15" />
                  {FRAME_STAGE.test(name) ? frameFloors(p.id) : null}
                </li>)}</ul>
                <p className="mt-2 text-[11px] text-muted-foreground">{tr('Этапы ещё не созданы — добавьте их кнопкой «Изменить этапы».')}</p>
              </>}
            </div>
          </div>
          <div className="mt-auto grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 pt-2">
            <Link to="/construction/$id" params={{ id: p.id }} aria-label={`${tr('Открыть объект')} «${p.name}»`} className="relative z-20 min-w-0 break-words font-display text-base font-extrabold tracking-tight text-primary hover:underline">
              {withMoney ? <>{tr('Итог')} {money ? formatMoney(spent.get(p.id) ?? 0) : '—'}</> : tr('Открыть объект')}
            </Link>
            <Button size="sm" variant="ghost" className="relative z-20 h-7 px-1.5 text-[11px]" onClick={() => setSelected(p)}><HardHat className="mr-1.5 h-3.5 w-3.5" />{tr('Изменить этапы')}</Button>
          </div>
        </article>;
      })}</div>

      {site.isLoading ? <p role="status" className="text-sm text-muted-foreground">{tr('Загрузка данных…')}</p> : <Construction3D blocks={models} onMark={onMark} />}

      {withMoney && !site.isLoading && <section className="rounded-2xl border border-border bg-card p-5">
        <p className={eyebrow}>{tr('Деньги площадки')}</p>
        <h2 className="mt-3 break-words text-xl font-bold">{title}</h2>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <div className="min-w-0">
            <div className="flex items-baseline justify-between gap-3 rounded-xl bg-primary px-3.5 py-3 text-primary-foreground"><span className="text-sm font-semibold">{tr('Потрачено по блокам')}</span><strong className="text-lg tabular-nums">{money ? formatMoney(money.total) : '—'}</strong></div>
            {!money ? <p role="alert" className="px-3.5 py-2.5 text-sm text-destructive">{tr('Не удалось загрузить расходы')}</p> : !money.categories.length ? <p className="px-3.5 py-2.5 text-sm text-muted-foreground">{tr('Расходы пока не записаны')}</p>
              : <ul>{money.categories.map(c => <li key={c.category} className={row}><span className="min-w-0 break-words">{category(c.category)}</span><strong className="shrink-0 tabular-nums">{formatMoney(c.amount)}</strong></li>)}</ul>}
          </div>
          <div className="min-w-0 space-y-3">
            <div>
              <div className="flex items-baseline justify-between gap-3 rounded-xl bg-primary/10 px-3.5 py-3 text-primary"><span className="text-sm font-semibold">{tr('Использовано по блокам')}</span><strong className="text-lg tabular-nums">{money ? formatMoney(money.total) : '—'}</strong></div>
              {money && <ul>{money.blocks.map(b => <li key={b.id} className={row}><span className="min-w-0 break-words">{visible.find(p => p.id === b.id)?.name} <small className="text-muted-foreground">· {tr('доля')} {b.share} %</small></span><strong className="shrink-0 tabular-nums">{formatMoney(b.amount)}</strong></li>)}</ul>}
            </div>
            <div>
              <div className="flex items-baseline justify-between gap-3 rounded-xl bg-warning/15 px-3.5 py-3 text-warning-foreground"><span className="text-sm font-semibold">{tr('На складе, не использовано')}</span><strong className="text-lg tabular-nums">{stock ? formatMoney(stockTotal) : '—'}</strong></div>
              {!stock ? <p role="alert" className="px-3.5 py-2.5 text-sm text-destructive">{tr('Не удалось загрузить склад')}</p> : !stock.length ? <p className="px-3.5 py-2.5 text-sm text-muted-foreground">{tr('Склад пуст')}</p>
                : <ul>{stock.slice(0, 6).map(item => <li key={item.id} className={row}><span className="min-w-0 break-words">{item.name} <small className="text-muted-foreground">· {Number(item.quantity).toLocaleString('ru-RU')} {item.unit}</small></span><strong className="shrink-0 tabular-nums">{formatMoney(item.value)}</strong></li>)}{stock.length > 6 && <li className="px-3.5 py-2 text-xs text-muted-foreground">{tr('ещё')} {stock.length - 6}</li>}</ul>}
            </div>
          </div>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">{tr('Суммы — из раздела «Расходы» по каждому блоку; склад — текущие остатки по цене прихода.')}</p>
      </section>}
    </>}

    <ConstructionGallery block={gallery} onClose={() => setGallery(null)} />
    <Dialog open={!!selected} onOpenChange={open => { if (!open) { setSelected(null); void rows.refetch(); } }}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{selected?.name} · {tr('Этапы строительства')}</DialogTitle></DialogHeader>{selected && <StagesPanel projectId={selected.id} companyId={companyId} canEdit={!isDirector} canDelete={isOwner && !isDirector} />}</DialogContent></Dialog>
  </div>;
}
