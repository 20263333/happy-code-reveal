import { createFileRoute, Link } from '@tanstack/react-router';
import { useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { ArrowLeft, CheckCheck, HardHat, Images, Menu, ScrollText, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { StagesPanel } from '@/components/stages-panel';
import { Construction3D } from '@/components/construction-3d';
import { ConstructionGallery } from '@/components/construction-gallery';
import { supabase } from '@/integrations/supabase/client';
import { useBlockCard } from '@/lib/block-card-data';
import { blockMoney, ELEMENT_KINDS, floorElements, floorShare, type ElementKind } from '@/lib/block-card';
import { buildScene, markRequest, type Block3D } from '@/lib/monitoring-3d-model';
import { blockStatus, DEFAULT_STAGES, exactProgress } from '@/lib/construction-repayment';
import { frameStages, PIT_STAGES, stageShare, WALL_STAGES, weightedProgress } from '@/lib/block-monitoring';
import { computeAllowedPages } from '@/lib/app-pages';
import { EXPENSE_CATEGORIES, formatDate } from '@/lib/constants';
import { fixStorageUrl } from '@/lib/storage-url';
import { useAuth } from '@/hooks/use-auth';
import { usePrefs } from '@/lib/preferences';
import { useT } from '@/lib/i18n';
import { markWalls } from '@/lib/wall-marks.functions';
import { rememberMarks } from '@/lib/wall-marks-cache';
import { applyWallMarks, type MarkRequest, type WallMarks } from '@/lib/wall-marks';

const TABS = ['work', 'material', 'pay'] as const;
type Tab = typeof TABS[number];

export const Route = createFileRoute('/_app/construction_/$id')({
  validateSearch: (search: Record<string, unknown>): { tab?: Tab; stage?: string; floor?: number } => {
    const tab = TABS.find(item => item === search['tab']);
    const stage = typeof search['stage'] === 'string' ? search['stage'] : undefined;
    const floor = Number(search['floor']);
    return { ...(tab ? { tab } : {}), ...(stage ? { stage } : {}), ...(Number.isInteger(floor) && floor >= 0 ? { floor } : {}) };
  },
  head: () => ({ meta: [{ title: 'Корти блок — Binosoz.tj' }, { name: 'description', content: 'Корҳо, мавод ва пардохтҳои як блок аз рӯи ошёнаҳо.' }, { name: 'robots', content: 'noindex' }] }),
  component: BlockCardPage,
});

const percent = (value: number) => `${value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })}%`;
const FRAME_STAGE = /монолит|каркас|бетон|скелет/i;
const GROUP_NAMES: Record<ElementKind, string> = { columns: 'Колонны', cores: 'Диафрагмы жёсткости', plate: 'Перекрытие', walls: 'Стены' };
const STATE_NAMES = { done: 'Выполнено', work: 'В работе', ahead: 'Не начато' } as const;
const card = 'rounded-2xl border border-border bg-card p-4';
const cell = 'border-b border-border/70 px-3 py-2 text-sm';

function BlockCardPage() {
  const { id } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { companyId, isDirector, isOwner, isPlatformAdmin, department, extraPages, deniedPages } = useAuth();
  const { tr, t } = useT();
  const { formatMoney } = usePrefs();
  // Money and the warehouse link follow the pages this person may already open.
  const pagesAllowed = computeAllowedPages(department, extraPages, deniedPages);
  const full = isOwner || isDirector || isPlatformAdmin;
  const withMoney = full || pagesAllowed.has('/expenses');
  const withWarehouse = full || pagesAllowed.has('/warehouse');
  const query = useBlockCard(id, companyId, withMoney);
  const data = query.data;
  const [editStages, setEditStages] = useState(false);
  const [gallery, setGallery] = useState(false);
  const [group, setGroup] = useState<ElementKind | null>(null);

  // Marks made in this visit show at once; saves go one after another so two quick clicks cannot overwrite each other.
  const saveMarks = useServerFn(markWalls);
  const client = useQueryClient();
  const [marked, setMarked] = useState<WallMarks | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const savedMarks = data?.marks ?? null;
  const onMark = isOwner && savedMarks ? (request: MarkRequest) => {
    setMarked(previous => applyWallMarks(previous ?? savedMarks, request.add, request.remove, new Date().toISOString().slice(0, 10)));
    queue.current = queue.current.then(() => saveMarks({ data: { project_id: request.blockId, add: request.add, remove: request.remove } })).then(() => rememberMarks(client, request, new Date().toISOString().slice(0, 10))).catch((error: unknown) => {
      toast.error(error instanceof Error ? error.message : tr('Не удалось сохранить отметку'));
      setMarked(null);
      void query.refetch();
    });
  } : undefined;

  const stages = data?.stages ?? [];
  const model: Block3D | null = useMemo(() => {
    if (!data?.floors) return null;
    const list = data.stages.map(s => ({ id: s.id, project_id: s.project_id, name: s.name, progress: s.progress, weight: Number(s.weight ?? 1), updated_at: '' }));
    return { id: data.block.id, name: data.block.name, floors: data.floors.length, units: 0, outline: data.outline ?? null, progress: weightedProgress(frameStages(list)), pit: stageShare(list, PIT_STAGES), walls: stageShare(list, WALL_STAGES), marks: marked ?? data.marks ?? null };
  }, [data, marked]);
  const elements = useMemo(() => model ? floorElements(model) : [], [model]);
  const money = data?.expenses ? blockMoney(data.expenses, data.wages ?? []) : null;

  if (query.isLoading) return <p role="status">{tr('Загрузка…')}</p>;
  if (query.isError) return <p role="alert" className="text-destructive">{tr('Хатогӣ ҳангоми боркунӣ')}</p>;
  if (!data) return <div className="space-y-3"><p className="text-muted-foreground">{tr('Блок не найден')}</p><Button asChild variant="outline" size="sm"><Link to="/construction"><ArrowLeft className="mr-2 h-4 w-4" />{tr('Ход строительства')}</Link></Button></div>;

  const tab: Tab = search.tab ?? 'work';
  // A block without stages still shows the standard ones, so the frame and the walls can be marked floor by floor.
  const shown = stages.length ? stages.map(s => ({ id: s.id, name: s.name, progress: Math.min(100, Math.max(0, Number(s.progress) || 0)), row: s })) : DEFAULT_STAGES.map(name => ({ id: name, name, progress: 0, row: null }));
  const stage = shown.find(s => s.id === search.stage) ?? shown.find(s => FRAME_STAGE.test(s.name)) ?? shown[0];
  const kinds = !stage ? null : FRAME_STAGE.test(stage.name) ? ELEMENT_KINDS.frame : WALL_STAGES.test(stage.name) ? ELEMENT_KINDS.walls : null;
  const level = elements[Math.min(search.floor ?? 0, Math.max(0, elements.length - 1))];
  const kind = kinds ? (group && kinds.includes(group) ? group : kinds[0]) : undefined;
  const items = level && kind ? level.groups[kind] : [];
  const floorItems = level && kinds ? kinds.flatMap(k => level.groups[k]) : [];
  const toggle = (elementId: string) => {
    if (!onMark || !model) return;
    const request = markRequest(buildScene([model]), [model], elementId);
    if (request) onMark(request);
  };
  // Finishes every element of the shown group at once; the first click also keeps what the percent had already built.
  const finishAll = () => {
    const open = items.filter(item => item.state !== 'done');
    const first = open[0];
    if (!onMark || !model || !first) return;
    const request = markRequest(buildScene([model]), [model], first.id);
    if (request) onMark({ ...request, add: [...request.add, ...open.slice(1).map(item => item.id.slice(item.id.indexOf('|') + 1))] });
  };
  const status = blockStatus(stages);
  const category = (value: string) => { const found = EXPENSE_CATEGORIES.find(c => c.value === value); return found ? t(found.labelKey) : value; };
  const floorName = (floorId: string | null) => { const floor = data.floors?.find(f => f.id === floorId); return floor ? `${floor.floor_number} ${tr('этаж')}` : tr('Без этажа'); };
  const history = stage?.row ? (data.updates ?? []).filter(update => update.stage_id === stage.row?.id) : [];
  const stat = (label: string, value: string) => <span className="whitespace-nowrap text-sm text-muted-foreground">{label} <strong className="tabular-nums text-foreground">{value}</strong></span>;

  return <div className="min-w-0 space-y-4">
    <nav aria-label={tr('Навигация')} className="text-sm text-muted-foreground"><Link to="/construction" className="hover:underline">{tr('Ход строительства')}</Link> / <strong className="text-primary">{data.block.name}</strong></nav>
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
      <div className="min-w-0">
        <h1 className="break-words font-display text-2xl font-bold tracking-tight sm:text-3xl">{data.block.name}</h1>
        <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1" data-testid="block-stats">
          {stat(tr('Этажей'), data.floors ? String(data.floors.length) : '—')}
          {stat(tr('Квартир'), data.units == null ? '—' : String(data.units))}
          {stat(tr('Выполнено'), percent(exactProgress(stages)))}
          {withMoney && <>
            {stat(tr('Материалы'), money ? formatMoney(money.materials) : '—')}
            {stat(tr('Начислено бригадам'), data.wages ? formatMoney(money?.accrued ?? 0) : '—')}
            {stat(tr('Выдано'), data.wages ? formatMoney(money?.paid ?? 0) : '—')}
            {stat(tr('Итог расходов'), money ? formatMoney(money.total) : '—')}
          </>}
        </div>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="icon" variant="outline" aria-label={tr('Меню объекта')} title={tr('Меню объекта')}><Menu className="h-4 w-4" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild><Link to="/projects/$id" params={{ id: data.block.id }}><ScrollText className="mr-2 h-4 w-4" />{tr('Паспорт объекта')}</Link></DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setEditStages(true)}><HardHat className="mr-2 h-4 w-4" />{tr('Изменить этапы')}</DropdownMenuItem>
          {withWarehouse && <DropdownMenuItem asChild><Link to="/warehouse"><Truck className="mr-2 h-4 w-4" />{tr('Приёмка материалов')}</Link></DropdownMenuItem>}
          <DropdownMenuItem onSelect={() => setGallery(true)}><Images className="mr-2 h-4 w-4" />{tr('Галерея')}</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>

    <section className={card}>
      <div role="tablist" aria-label={tr('Разделы объекта')} className="inline-flex rounded-xl border border-border bg-muted/50 p-1">
        {TABS.filter(item => item === 'work' || withMoney).map(item => <button key={item} type="button" role="tab" aria-selected={tab === item} onClick={() => void navigate({ to: '.', search: previous => ({ ...previous, tab: item }), replace: true })}
          className={`rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors ${tab === item ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}>{tr(item === 'work' ? 'Работа' : item === 'material' ? 'Материал' : 'Оплата')}</button>)}
      </div>

      {tab === 'work' && <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={tr('Разделы работ')}>{shown.map(s => <button key={s.id} type="button" aria-pressed={stage?.id === s.id} onClick={() => void navigate({ to: '.', search: previous => ({ ...previous, stage: s.id }), replace: true })}
        className={`w-40 shrink-0 rounded-xl border px-3 py-2 text-left ${stage?.id === s.id ? 'border-primary bg-primary/10' : 'border-transparent hover:bg-muted/60'}`}>
        <span className="flex items-baseline justify-between gap-2 text-sm"><span className="min-w-0 break-words">{s.name}</span><strong className="shrink-0 text-xs tabular-nums text-primary">{percent(s.progress)}</strong></span>
        <span className="mt-1.5 block h-0.5 overflow-hidden rounded-full bg-primary/15"><span className="block h-full rounded-full bg-primary" style={{ width: `${s.progress}%` }} /></span>
      </button>)}</div>}

      {tab === 'material' && withMoney && <div className="mt-4 grid gap-5 lg:grid-cols-2">
        {!money ? <p role="alert" className="text-sm text-destructive">{tr('Не удалось загрузить расходы')}</p> : <>
          <div className="min-w-0">
            <h2 className="flex items-baseline justify-between gap-3 rounded-xl bg-primary px-3 py-2.5 text-sm font-semibold text-primary-foreground"><span>{tr('Расходы по видам')}</span><strong className="tabular-nums">{formatMoney(money.total)}</strong></h2>
            {!money.categories.length ? <p className="px-3 py-2.5 text-sm text-muted-foreground">{tr('Расходы пока не записаны')}</p> : <ul>{money.categories.map(c => <li key={c.category} className={`${cell} flex items-baseline justify-between gap-3`}><span className="min-w-0 break-words">{category(c.category)}</span><strong className="shrink-0 tabular-nums">{formatMoney(c.amount)}</strong></li>)}</ul>}
          </div>
          <div className="min-w-0">
            <h2 className="flex items-baseline justify-between gap-3 rounded-xl bg-primary/10 px-3 py-2.5 text-sm font-semibold text-primary"><span>{tr('Расходы по этажам')}</span><strong className="tabular-nums">{formatMoney(money.total)}</strong></h2>
            {!money.floors.size ? <p className="px-3 py-2.5 text-sm text-muted-foreground">{tr('Расходы пока не записаны')}</p> : <ul data-testid="floor-money">{[...(data.floors ?? []).map(f => f.id), null].filter(key => money.floors.has(key)).map(key => <li key={key ?? 'none'} className={`${cell} flex items-baseline justify-between gap-3`}><span>{floorName(key)}</span><strong className="shrink-0 tabular-nums">{formatMoney(money.floors.get(key) ?? 0)}</strong></li>)}</ul>}
            <p className="mt-2 text-xs text-muted-foreground">{tr('Этаж берётся из записи расхода; расход без этажа стоит отдельной строкой.')}</p>
          </div>
        </>}
        <div className="min-w-0 lg:col-span-2">
          <h2 className="text-sm font-semibold">{tr('Материалы на блоке')}</h2>
          {!data.materials ? <p role="alert" className="mt-2 text-sm text-destructive">{tr('Не удалось загрузить материалы')}</p> : !data.materials.length ? <p className="mt-2 text-sm text-muted-foreground">{tr('Материалы на этот блок ещё не выданы')}</p>
            : <div className="mt-2 overflow-x-auto"><table className="w-full min-w-[480px] text-left"><thead><tr className="text-xs text-muted-foreground"><th className={cell}>{tr('Материал')}</th><th className={`${cell} text-right`}>{tr('Количество')}</th><th className={`${cell} text-right`}>{tr('Цена')}</th><th className={`${cell} text-right`}>{tr('Сумма')}</th></tr></thead>
              <tbody>{data.materials.map(m => <tr key={m.id}><th scope="row" className={`${cell} font-normal`}>{m.name}</th><td className={`${cell} text-right tabular-nums`}>{Number(m.quantity).toLocaleString('ru-RU')} {m.unit}</td><td className={`${cell} text-right tabular-nums`}>{formatMoney(Number(m.unit_price))}</td><td className={`${cell} text-right font-semibold tabular-nums`}>{formatMoney(Number(m.quantity) * Number(m.unit_price))}</td></tr>)}</tbody></table></div>}
        </div>
      </div>}

      {tab === 'pay' && withMoney && <div className="mt-4 space-y-3">
        {!data.wages ? <p role="alert" className="text-sm text-destructive">{tr('Не удалось загрузить выплаты')}</p> : <>
          <div className="grid gap-2 sm:grid-cols-3">{([['Начислено', money?.accrued ?? 0], ['Выдано', money?.paid ?? 0], ['Остаток', money?.debt ?? 0]] as const).map(([label, value]) => <p key={label} className="rounded-xl bg-muted/50 px-3 py-2.5 text-sm text-muted-foreground">{tr(label)}<strong className="block text-lg tabular-nums text-foreground">{formatMoney(value)}</strong></p>)}</div>
          {!data.wages.length ? <p className="text-sm text-muted-foreground">{tr('Выплат рабочим по этому блоку ещё нет')}</p>
            : <div className="overflow-x-auto"><table className="w-full min-w-[560px] text-left" data-testid="wages"><thead><tr className="text-xs text-muted-foreground"><th className={cell}>{tr('Период')}</th><th className={cell}>{tr('Кому')}</th><th className={`${cell} text-right`}>{tr('Дней')}</th><th className={`${cell} text-right`}>{tr('Начислено')}</th><th className={`${cell} text-right`}>{tr('Выдано')}</th><th className={`${cell} text-right`}>{tr('Остаток')}</th></tr></thead>
              <tbody>{data.wages.map(w => <tr key={w.id}><td className={`${cell} whitespace-nowrap`}>{formatDate(w.period_from)} – {formatDate(w.period_to)}</td><th scope="row" className={`${cell} font-normal`}>{w.worker ?? '—'}</th><td className={`${cell} text-right tabular-nums`}>{Number(w.days_worked).toLocaleString('ru-RU')}</td><td className={`${cell} text-right tabular-nums`}>{formatMoney(Number(w.total_amount))}</td><td className={`${cell} text-right tabular-nums`}>{formatMoney(Number(w.paid_amount))}</td><td className={`${cell} text-right font-semibold tabular-nums`}>{formatMoney(Math.max(0, Number(w.total_amount) - Number(w.paid_amount)))}</td></tr>)}</tbody></table></div>}
        </>}
      </div>}
    </section>

    {tab === 'work' && stage && <section className={card} data-testid="stage-panel">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-bold">{stage.name}</h2>
        <span className="text-xs text-muted-foreground">{tr(status === 'progress' ? 'В процессе' : status === 'done' ? 'Завершено' : 'Не начато')}</span>
      </div>
      {kinds ? !elements.length ? <p className="mt-2 text-sm text-muted-foreground">{tr('У блока ещё нет этажей — добавьте их в паспорте объекта.')}</p> : <>
        <p className="mt-3 text-xs text-muted-foreground">{tr('Этаж / уровень')} <strong className="text-foreground">{level ? `${level.floor + 1} ${tr('этаж')}` : ''}</strong></p>
        <div className="mt-1.5 flex flex-wrap gap-1.5" role="group" aria-label={tr('Этаж / уровень')}>{elements.map(floor => {
          const share = floorShare(floor, kinds) ?? 0;
          return <button key={floor.floor} type="button" aria-pressed={level?.floor === floor.floor} title={`${floor.floor + 1} ${tr('этаж')}, ${tr('Выполнено').toLowerCase()} ${percent(share)}`} onClick={() => void navigate({ to: '.', search: previous => ({ ...previous, floor: floor.floor }), replace: true })}
            className={`h-10 min-w-10 rounded-lg border px-2 text-sm font-bold tabular-nums ${share >= 100 ? 'border-success/50 bg-success/15 text-success' : share > 0 ? 'border-warning/50 bg-warning/15 text-warning-foreground' : 'border-border bg-muted/50 text-muted-foreground'} ${level?.floor === floor.floor ? 'ring-2 ring-primary ring-offset-1 ring-offset-background' : ''}`}>{floor.floor + 1}</button>;
        })}</div>
        <div className="mt-4 rounded-xl border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold">{tr('Элементы этажа')}</h3>
            <span className="rounded-lg bg-primary/10 px-2.5 py-1 text-xs font-medium text-primary" data-testid="floor-done">{tr('Выполнено')} {floorItems.filter(item => item.state === 'done').length} {tr('из')} {floorItems.length}</span>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{onMark ? tr('Нажмите на элемент, чтобы отметить его готовым; повторное нажатие снимает отметку.') : tr('Отмечать элементы может только владелец компании.')}</p>
          {kinds.length > 1 && <div className="mt-3 flex flex-wrap gap-1.5">{kinds.map(k => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setGroup(k)} className={`rounded-lg border px-3 py-1.5 text-sm ${kind === k ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:bg-muted/60'}`}>{tr(GROUP_NAMES[k])} <small className="tabular-nums opacity-80">{level?.groups[k].filter(item => item.state === 'done').length}/{level?.groups[k].length}</small></button>)}</div>}
          <div className="mt-3 flex flex-wrap gap-1.5" data-testid="floor-elements">{items.map(item => <button key={item.id} type="button" disabled={!onMark} aria-pressed={item.state === 'done'} onClick={() => toggle(item.id)}
            className={`rounded-lg border-l-4 border-y border-r px-2.5 py-1 text-left text-xs leading-4 ${item.state === 'done' ? 'border-success/60 bg-success/10' : item.state === 'work' ? 'border-warning/70 bg-warning/10' : 'border-border bg-muted/40'} ${onMark ? 'hover:brightness-95' : 'cursor-default'}`}>
            <strong className="block text-sm">{item.label}</strong><span className="text-muted-foreground">{tr(STATE_NAMES[item.state])}</span></button>)}</div>
          {onMark && items.some(item => item.state !== 'done') && <Button size="sm" variant="outline" className="mt-3" onClick={finishAll}><CheckCheck className="mr-2 h-4 w-4" />{tr('Отметить всё готовым')}</Button>}
        </div>
      </> : <div className="mt-3 space-y-3">
        <div className="h-1.5 overflow-hidden rounded-full bg-primary/15"><div className="h-full rounded-full bg-primary" style={{ width: `${stage.progress}%` }} /></div>
        {stage.row ? <p className="text-sm text-muted-foreground">{tr('Сроки')}: <strong className="text-foreground">{stage.row.start_date ? formatDate(stage.row.start_date) : '—'} – {stage.row.end_date ? formatDate(stage.row.end_date) : '—'}</strong></p>
          : <p className="text-sm text-muted-foreground">{tr('Этапы ещё не созданы — добавьте их кнопкой «Изменить этапы».')}</p>}
      </div>}
      {stage.row && <div className="mt-4">
        <h3 className="text-sm font-semibold">{tr('Журнал этапа')}</h3>
        {!data.updates ? <p role="alert" className="mt-1 text-sm text-destructive">{tr('Не удалось загрузить журнал')}</p> : !history.length ? <p className="mt-1 text-sm text-muted-foreground">{tr('Записей пока нет')}</p>
          : <ul className="mt-1">{history.slice(0, 12).map(update => <li key={update.id} className={`${cell} grid grid-cols-[auto_auto_minmax(0,1fr)] gap-3`}><span className="whitespace-nowrap text-muted-foreground">{formatDate(update.created_at)}</span><strong className="tabular-nums text-primary">{percent(Number(update.progress) || 0)}</strong><span className="min-w-0 break-words">{update.note ?? ''}</span></li>)}</ul>}
        <StagePhotos blockId={data.block.id} stageId={stage.row.id} />
      </div>}
    </section>}

    {model ? <Construction3D blocks={[model]} onMark={onMark} /> : <p role="alert" className="text-sm text-destructive">{tr('Не удалось прочитать этажи блоков')}</p>}

    <ConstructionGallery block={gallery ? data.block : null} onClose={() => setGallery(false)} />
    <Dialog open={editStages} onOpenChange={open => { if (!open) { setEditStages(false); void query.refetch(); } }}><DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-3xl"><DialogHeader><DialogTitle>{data.block.name} · {tr('Этапы строительства')}</DialogTitle></DialogHeader>{editStages && <StagesPanel projectId={data.block.id} companyId={companyId} canEdit={!isDirector} canDelete={isOwner && !isDirector} />}</DialogContent></Dialog>
  </div>;
}

/** Photo report of one stage, from the photos already attached to it; links live five minutes and are renewed on every read. */
function StagePhotos({ blockId, stageId }: { blockId: string; stageId: string }) {
  const { tr } = useT();
  const photos = useQuery({ queryKey: ['stage-photos', blockId, stageId], staleTime: 0, queryFn: async () => {
    const { data, error } = await supabase.from('construction_photos').select('id, photo_path, note, taken_at').eq('project_id', blockId).eq('stage_id', stageId).order('taken_at', { ascending: false }).limit(24);
    if (error) throw error;
    const rows = data ?? [];
    if (!rows.length) return [];
    const signed = await supabase.storage.from('construction-photos').createSignedUrls(rows.map(row => row.photo_path), 300);
    return rows.map((row, i) => { const url = signed.data?.[i]?.signedUrl; return { ...row, url: url ? fixStorageUrl(url) : null }; });
  }});
  return <div className="mt-4">
    <h3 className="text-sm font-semibold">{tr('Фотоотчёт')}</h3>
    {photos.isError ? <p role="alert" className="mt-1 text-sm text-destructive">{tr('Хатогӣ ҳангоми боркунӣ')}</p> : photos.isLoading ? <p role="status" className="mt-1 text-sm text-muted-foreground">{tr('Загрузка…')}</p> : !photos.data?.length ? <p className="mt-1 text-sm text-muted-foreground">{tr('Фотографий пока нет')}</p>
      : <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{photos.data.map(photo => <figure key={photo.id} className="min-w-0 overflow-hidden rounded-lg border border-border bg-muted/30">
        {photo.url ? <img src={photo.url} alt={photo.note ?? tr('Фотоотчёт')} loading="lazy" className="aspect-4/3 w-full object-cover" /> : <div className="aspect-4/3 w-full" />}
        <figcaption className="px-2 py-1 text-[11px] text-muted-foreground">{formatDate(photo.taken_at)}{photo.note ? ` · ${photo.note}` : ''}</figcaption>
      </figure>)}</div>}
  </div>;
}
