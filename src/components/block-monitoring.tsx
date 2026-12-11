import { useEffect, useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import { Line, LineChart, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { EXPENSE_CATEGORIES, NON_FUND_CATEGORIES } from '@/lib/constants';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/preferences';
import { getBlockMonitoring } from '@/lib/block-monitoring.functions';
import { MonitoringTimeline } from './monitoring-timeline';
import { MonitoringFootprint } from './monitoring-footprint';
import { useAuth } from '@/hooks/use-auth';
import { Fallback3D, Reason } from './3d/draw-guard';
import { percentChange, shiftDate, type BlockMonitoringData, type PeriodKey } from '@/lib/block-monitoring';


const num = (value: number, digits = 0) => value.toLocaleString('ru-RU', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const compact = (value: number) => value.toLocaleString('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });
const pad = (value: number) => String(value).padStart(2, '0');
const card = 'min-w-0 rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5';

type Chip = 'today' | 'yesterday' | 'week';
type Mode = 'month' | 'year';
type Bar = { label: string; a: number; b?: number; top?: string };

function usePeriod(initial: Mode) {
  const now = new Date();
  const [mode, setMode] = useState<Mode>(initial);
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const step = (dir: number) => {
    if (mode === 'year') return setYear(y => y + dir);
    const next = month + dir;
    if (next < 1) { setMonth(12); setYear(y => y - 1); }
    else if (next > 12) { setMonth(1); setYear(y => y + 1); }
    else setMonth(next);
  };
  return { mode, setMode, year, month, step, prefix: mode === 'year' ? `${year}-` : `${year}-${pad(month)}-` };
}
type Period = ReturnType<typeof usePeriod>;

function PeriodControls({ period, label }: { period: Period; label: string }) {
  const { tr } = useT();
  return <div className="flex flex-wrap items-center gap-2">
    <Button size="icon" variant="outline" className="h-7 w-7" aria-label={tr('Назад')} onClick={() => period.step(-1)}><ChevronLeft className="h-4 w-4" /></Button>
    <strong className="min-w-16 text-center text-sm tabular-nums">{label}</strong>
    <Button size="icon" variant="outline" className="h-7 w-7" aria-label={tr('Вперёд')} onClick={() => period.step(1)}><ChevronRight className="h-4 w-4" /></Button>
    <div role="tablist" className="ml-1 flex gap-1">
      {(['month', 'year'] as const).map(mode => <Button key={mode} role="tab" aria-selected={period.mode === mode} size="sm" variant={period.mode === mode ? 'default' : 'outline'} className="h-7 px-2.5" onClick={() => period.setMode(mode)}>{tr(mode === 'month' ? 'Месяц' : 'Год')}</Button>)}
    </div>
  </div>;
}

function Bars({ bars, label }: { bars: Bar[]; label: string }) {
  const max = Math.max(1, ...bars.map(bar => bar.a + (bar.b ?? 0)));
  return <div role="img" aria-label={label} className="flex h-44 items-end gap-px">
    {bars.map(bar => <div key={bar.label} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end">
      {bar.top ? <span className="whitespace-nowrap text-[8px] font-semibold leading-tight tabular-nums">{bar.top}</span> : null}
      {bar.b ? <div className="w-full rounded-t-sm bg-warning" style={{ height: `${(bar.b / max) * 82}%` }} /> : null}
      <div className={`w-full bg-success ${bar.b ? '' : 'rounded-t-sm'}`} style={{ height: `${(bar.a / max) * 82}%` }} />
      <span className="mt-1 text-[8px] leading-none text-muted-foreground">{bar.label}</span>
    </div>)}
  </div>;
}

type KpiRow = { label: string; value: string };
/** Summary card; with rows it opens a breakdown on hover or keyboard focus, and on tap when the card is not a link. */
function Kpi({ label, value, sub, delta, extra, to, rows, note }: { label: string; value: string; sub?: ReactNode; delta?: number | null; extra?: ReactNode; to?: '/payments' | '/expenses'; rows?: KpiRow[]; note?: string }) {
  const { tr } = useT();
  const [open, setOpen] = useState(false);
  const body = <span className="flex h-full items-start justify-between gap-2">
    <span className="block min-w-0">
      <span className="block text-xs text-muted-foreground">{label}</span>
      <strong className="block text-base leading-snug tabular-nums">{value}</strong>
      {sub ? <span className="block text-xs text-muted-foreground">{sub}{rows ? <span aria-hidden="true"> ▾</span> : null}</span> : null}
    </span>
    <span className="flex shrink-0 flex-col items-end gap-1">
      {delta == null ? null : <em title={tr('К тем же дням прошлого месяца')} className={`text-[11px] font-semibold not-italic ${delta >= 0 ? 'text-success' : 'text-destructive'}`}>{delta >= 0 ? '▲' : '▼'} {Math.abs(delta)}%</em>}
      {extra}
    </span>
  </span>;
  const cls = 'block min-w-0 rounded-2xl border border-border bg-card px-4 py-3 text-left shadow-xs';
  const cardEl = to ? <Link to={to} className={`${cls} transition-colors hover:border-primary`}>{body}</Link> : rows ? <button type="button" aria-expanded={open} onClick={() => setOpen(value => !value)} className={`${cls} transition-colors hover:border-primary`}>{body}</button> : <div className={cls}>{body}</div>;
  if (!rows) return cardEl;
  return <HoverCard open={open} onOpenChange={setOpen} openDelay={80} closeDelay={120}>
    <HoverCardTrigger asChild>{cardEl}</HoverCardTrigger>
    <HoverCardContent align="start" sideOffset={6} data-testid="kpi-breakdown" className="w-[22rem] max-w-[calc(100vw-2rem)] rounded-2xl p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <strong className="block text-base tabular-nums">{value}</strong>
      {rows.length ? <ul className="mt-3 space-y-1.5 border-t border-border pt-3 text-sm">{rows.map(row => <li key={row.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
        <span className="min-w-0 break-words text-muted-foreground">{row.label}</span><strong className="whitespace-nowrap tabular-nums">{row.value}</strong>
      </li>)}</ul> : null}
      {note ? <p className="mt-3 text-xs text-muted-foreground">{note}</p> : null}
    </HoverCardContent>
  </HoverCard>;
}

function Ring({ percent }: { percent: number }) {
  return <div className="relative h-11 w-11">
    <svg viewBox="0 0 36 36" className="h-full w-full -rotate-90">
      <circle cx="18" cy="18" r="15" fill="none" stroke="var(--muted)" strokeWidth="4" />
      <circle cx="18" cy="18" r="15" fill="none" stroke="var(--success)" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(Math.min(100, percent) / 100) * 94.25} 94.25`} />
    </svg>
    <span className="absolute inset-0 flex items-center justify-center text-[10px] font-semibold tabular-nums">{percent}%</span>
  </div>;
}

export function BlockMonitoring({ companyId, projectIds, filter }: { companyId: string | null; projectIds: Set<string> | null; filter?: ReactNode }) {
  const { tr, lang, t } = useT();
  const { formatMoney } = usePrefs();
  const { isOwner } = useAuth();
  const [today, setToday] = useState<string | null>(null);
  useEffect(() => { setToday(new Date().toLocaleDateString('sv-SE')); }, []);
  const [year, setYear] = useState(new Date().getFullYear());
  const [chip, setChip] = useState<Chip | null>(null);
  const expectedPeriod = usePeriod('year');
  const salesPeriod = usePeriod('month');
  const receiptsPeriod = usePeriod('month');
  const load = useServerFn(getBlockMonitoring);
  const ids = projectIds ? Array.from(projectIds).sort() : null;
  const { data, isPending, isError, isFetching, refetch } = useQuery({
    queryKey: ['block-monitoring', companyId, ids, year, today],
    enabled: !!companyId && !!today,
    queryFn: () => load({ data: { project_ids: ids, year, today: today ?? '' } }),
    staleTime: 60_000,
    placeholderData: previous => previous,
  });
  const locale = lang === 'tg' ? 'tg-TJ' : 'ru-RU';
  const monthName = (month: number, format: 'short' | 'long' = 'short') => new Date(2024, month - 1, 1).toLocaleDateString(locale, { month: format });
  const periodLabel = (period: Period) => period.mode === 'year' ? String(period.year) : `${monthName(period.month)} ${period.year}`;
  const unavailable = <span title={tr('Не удалось загрузить показатели')}>—</span>;

  const chips: { key: Chip; badge: string; label: string }[] = today ? [
    { key: 'today', badge: String(Number(today.slice(8))), label: 'Сегодня' },
    { key: 'yesterday', badge: String(Number(shiftDate(today, -1).slice(8))), label: 'Вчера' },
    { key: 'week', badge: `7 ${tr('дн')}`, label: 'Неделя' },
  ] : [];

  const header = <div className="space-y-3"><div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
    <div className="flex gap-3">
      {chips.map(item => <button key={item.key} type="button" aria-pressed={chip === item.key} onClick={() => setChip(current => current === item.key ? null : item.key)} className="flex flex-col items-center gap-1 text-[11px] font-semibold">
        <span className={`flex h-11 w-11 items-center justify-center rounded-full border-2 text-sm tabular-nums transition-colors ${chip === item.key ? 'border-primary bg-primary text-primary-foreground' : 'border-warning bg-card text-foreground hover:border-primary'}`}>{item.badge}</span>
        {tr(item.label)}
      </button>)}
    </div>
    <h1 className="order-first col-span-2 text-center font-display text-3xl font-semibold tracking-tight sm:order-none sm:col-span-1">{tr('Мониторинг')}</h1>
    <div className="flex items-center justify-end">
      <Button size="icon" variant="outline" aria-label={tr('Навсозӣ')} title={tr('Навсозӣ')} disabled={isFetching} onClick={() => void refetch()}><RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /></Button>
    </div>
  </div>{filter}</div>;

  if (isPending) return <section className="min-w-0 space-y-4">{header}<p role="status" className="text-sm text-muted-foreground">{tr('Загрузка данных…')}</p></section>;
  if (isError) return <section className="min-w-0 space-y-4">{header}<p role="alert" className="text-sm text-destructive">{tr('Не удалось загрузить показатели')}</p></section>;
  if (!data?.blocks.length) return <section className="min-w-0 space-y-4">{header}<p className="text-sm text-muted-foreground">{tr('Нет доступных блоков')}</p></section>;

  const view: BlockMonitoringData = data;
  const scheme = isOwner ? <MonitoringFootprint blocks={view.blocks.map(block => ({ id: block.id, name: block.name }))} outlines={view.frame.outlines} placements={view.frame.placements} site={view.frame.floors ? view.blocks.map(block => ({ id: block.id, name: block.name, floors: view.frame.floors?.[block.id] ?? 0, units: block.stats?.apartmentsTotal ?? 0, progress: null, outline: view.frame.outlines?.[block.id] ?? null, position: view.frame.placements?.[block.id] ?? null })) : null} /> : null;
  const { blocks, detail, periods } = view;
  const statsReady = blocks.every(block => block.stats);
  const total = (pick: (stats: NonNullable<(typeof blocks)[number]['stats']>) => number) => statsReady ? blocks.reduce((sum, block) => sum + (block.stats ? pick(block.stats) : 0), 0) : null;
  const totals = { revenue: total(s => s.revenue), received: total(s => s.paymentsSum), debt: total(s => s.totalDebt), spent: total(s => s.expensesSum), apartments: total(s => s.apartmentsTotal) };
  const details = detail ? blocks.map(block => detail.blocks[block.id] ?? { contracts: 0, areaSold: 0, areaTotal: 0, overdue: 0 }) : null;
  const sumDetail = (key: 'contracts' | 'areaSold' | 'areaTotal') => details ? details.reduce((sum, item) => sum + item[key], 0) : null;
  const contracts = sumDetail('contracts');
  const areaSold = sumDetail('areaSold');
  const areaTotal = sumDetail('areaTotal');
  const money = (value: number | null | undefined) => value == null ? '—' : formatMoney(value);
  const cell = (value: number | null | undefined, digits = 0) => value == null ? unavailable : num(value, digits);

  const figures = chip ? periods[chip as PeriodKey] : null;
  const shown = chip
    ? { contracts: figures?.contracts ?? null, received: figures?.received ?? null, spent: figures?.spent ?? null }
    : { contracts: totals.revenue, received: totals.received, spent: totals.spent };
  const delta = (key: 'contracts' | 'received') => chip || !periods.month || !periods.prevMonth ? null : percentChange(periods.month[key], periods.prevMonth[key]);
  const soldPercent = contracts != null && totals.apartments ? Math.round((contracts / totals.apartments) * 100) : null;

  // Breakdown shown when the pointer rests on the spending and balance cards; it follows the chosen day or week.
  const byCategory = view.spent ? Object.entries(view.spent[chip ?? 'all']).filter(([, amount]) => amount !== 0).sort((a, b) => b[1] - a[1]) : null;
  const categoryName = (value: string) => { const found = EXPENSE_CATEGORIES.find(item => item.value === value); return found ? t(found.labelKey) : value === 'other' ? tr('Прочее') : value; };
  const spentRows: KpiRow[] = byCategory ? [
    ...byCategory.slice(0, 9).map(([name, amount]) => ({ label: categoryName(name), value: formatMoney(amount) })),
    ...(byCategory.length > 9 ? [{ label: `${tr('Прочее')} (${byCategory.length - 9})`, value: formatMoney(byCategory.slice(9).reduce((sum, [, amount]) => sum + amount, 0)) }] : []),
  ] : [];
  const outside = byCategory ? byCategory.filter(([name]) => (NON_FUND_CATEGORIES as readonly string[]).includes(name)) : [];
  const outsideSum = outside.reduce((sum, [, amount]) => sum + amount, 0);
  const balanceRows: KpiRow[] = shown.received == null || shown.spent == null ? [] : [
    { label: tr('Получено'), value: formatMoney(shown.received) },
    { label: tr('Потрачено на стройку'), value: `−${formatMoney(shown.spent - outsideSum)}` },
    ...outside.map(([name, amount]) => ({ label: categoryName(name), value: `−${formatMoney(amount)}` })),
  ];
  const unread = view.spent ? undefined : tr('Разбивку по категориям загрузить не удалось');

  let balance = 0;
  const months = (view.months ?? []).map(month => { balance += month.difference; return { ...month, balance, label: monthName(month.month) }; });
  const yearReceived = months.reduce((sum, month) => sum + month.received, 0);
  const yearSpent = months.reduce((sum, month) => sum + month.expenses, 0);

  const buckets = (period: Period) => period.mode === 'year' ? 12 : new Date(period.year, period.month, 0).getDate();
  const bucketOf = (period: Period, date: string) => Number(period.mode === 'year' ? date.slice(5, 7) : date.slice(8, 10)) - 1;
  const salesRows = (detail?.sales ?? []).filter(row => row.date.startsWith(salesPeriod.prefix));
  const salesBars: Bar[] = Array.from({ length: buckets(salesPeriod) }, (_, i) => ({ label: String(i + 1), a: 0 }));
  for (const row of salesRows) { const bar = salesBars[bucketOf(salesPeriod, row.date)]; if (bar) bar.a += row.count; }
  for (const bar of salesBars) if (bar.a) bar.top = String(bar.a);
  const receiptRows = (detail?.receipts ?? []).filter(row => row.date.startsWith(receiptsPeriod.prefix));
  const receiptBars: Bar[] = Array.from({ length: buckets(receiptsPeriod) }, (_, i) => ({ label: String(i + 1), a: 0, b: 0 }));
  for (const row of receiptRows) { const bar = receiptBars[bucketOf(receiptsPeriod, row.date)]; if (bar) { bar.a += row.first; bar.b = (bar.b ?? 0) + row.repayment; } }
  for (const bar of receiptBars) { const sum = bar.a + (bar.b ?? 0); if (sum) bar.top = String(Math.round(sum / 1000)); }
  const firstSum = receiptRows.reduce((sum, row) => sum + row.first, 0);
  const repaymentSum = receiptRows.reduce((sum, row) => sum + row.repayment, 0);

  const expectedPrefix = expectedPeriod.prefix.slice(0, expectedPeriod.mode === 'year' ? 4 : 7);
  const expectedRows = [
    ...(detail && detail.overdue > 0 ? [{ label: tr('Просрочено'), amount: detail.overdue, late: true }] : []),
    ...(detail?.expected ?? []).filter(row => row.month.startsWith(expectedPrefix)).map(row => ({ label: monthName(Number(row.month.slice(5, 7)), 'long'), amount: row.amount, late: false })),
  ];
  const expectedMax = Math.max(1, ...expectedRows.map(row => row.amount));
  const heads = ['Блок', 'Продано', 'Площадь, м²', 'Сред. цена за м²', 'Сумма договоров', 'Получено', 'Осталось получить', 'Просрочено', 'Потрачено', 'Ход строительства'];

  return <section className="min-w-0 space-y-4">
    {header}
    {chip ? <p className="text-xs text-muted-foreground">{tr('Показаны данные за период')}: {tr(chip === 'today' ? 'Сегодня' : chip === 'yesterday' ? 'Вчера' : 'Неделя')}</p> : null}
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
      <Kpi label={tr('Договоры')} value={money(shown.contracts)} delta={delta('contracts')}
        sub={chip || contracts == null ? undefined : <>{contracts} {tr('из')} {totals.apartments ?? '—'} {tr('помещений')} · {num(areaSold ?? 0, 2)} м²</>}
        extra={chip || soldPercent == null ? undefined : <Ring percent={soldPercent} />} />
      <Kpi label={tr('Получено')} value={money(shown.received)} delta={delta('received')} sub={tr('взносы и платежи')} />
      <Kpi label={tr('Погашение')} value={money(totals.debt)} to="/payments" sub={detail ? <span className="text-destructive">{tr('просрочено')} {formatMoney(detail.overdue)}</span> : undefined} />
      <Kpi label={tr('Потрачено на стройку')} value={money(shown.spent)} to="/expenses" sub={tr('итог расходов')} rows={spentRows} {...(unread ? { note: unread } : spentRows.length ? {} : { note: tr(shown.spent ? 'Разбивку по категориям загрузить не удалось' : 'Расходы пока не записаны') })} />
      <Kpi label={tr('Остаток в кассе')} value={money(shown.received == null || shown.spent == null ? null : shown.received - shown.spent)} sub={tr('получено минус потрачено')} rows={balanceRows} {...(unread ? { note: unread } : {})} />
    </div>

    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)]">
      <article className={card}>
        <h2 className="mb-3 text-lg font-semibold">{tr('По блокам')}</h2>
        <div className="max-w-full overflow-x-auto">
          <table className="w-full min-w-[980px] text-sm">
            <thead className="border-b border-border text-xs text-muted-foreground"><tr>{heads.map((label, i) => <th key={label} className={`px-2 py-2 font-semibold ${i ? 'text-right' : 'text-left'}`}>{tr(label)}</th>)}</tr></thead>
            <tbody>{blocks.map((block, i) => {
              const item = details?.[i];
              return <tr key={block.id} className="border-b border-border">
                <th scope="row" className="whitespace-nowrap px-2 py-2.5 text-left"><Link to="/projects/$id" params={{ id: block.id }} className="font-semibold hover:text-primary hover:underline">{block.name}</Link></th>
                <td className="px-2 py-2.5 text-right tabular-nums">{item && block.stats ? `${item.contracts}/${block.stats.apartmentsTotal}` : unavailable}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{item ? `${num(item.areaSold, 2)} / ${num(item.areaTotal, 2)}` : unavailable}</td>
                <td className="px-2 py-2.5 text-right tabular-nums">{item && block.stats && item.areaSold > 0 ? num(block.stats.revenue / item.areaSold) : '—'}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{cell(block.stats?.revenue)}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{cell(block.stats?.paymentsSum)}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{cell(block.stats?.totalDebt)}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums text-destructive">{cell(item?.overdue)}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right tabular-nums">{cell(block.stats?.expensesSum)}</td>
                <td className="min-w-28 px-2 py-2.5 text-right">{block.progress == null ? <span className="text-xs text-muted-foreground">{block.stages == null ? unavailable : tr('Нет этапов')}</span> : <div className="flex items-center justify-end gap-2"><Progress value={block.progress} className="h-1.5 w-16" /><span className="tabular-nums">{block.progress}%</span></div>}</td>
              </tr>;
            })}</tbody>
            <tfoot><tr className="border-t-2 border-border font-semibold">
              <th scope="row" className="px-2 py-3 text-left">{tr('Всего')}</th>
              <td className="px-2 py-3 text-right tabular-nums">{contracts != null && totals.apartments != null ? `${contracts}/${totals.apartments}` : unavailable}</td>
              <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">{areaSold != null && areaTotal != null ? `${num(areaSold, 2)} / ${num(areaTotal, 2)}` : unavailable}</td>
              <td className="px-2 py-3 text-right tabular-nums">{areaSold && totals.revenue != null ? num(totals.revenue / areaSold) : '—'}</td>
              <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">{cell(totals.revenue)}</td>
              <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">{cell(totals.received)}</td>
              <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">{cell(totals.debt)}</td>
              <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums text-destructive">{cell(detail?.overdue)}</td>
              <td className="whitespace-nowrap px-2 py-3 text-right tabular-nums">{cell(totals.spent)}</td>
              <td />
            </tr></tfoot>
          </table>
        </div>
      </article>

      <article className={`${card} space-y-3 self-start`}>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <h2 className="text-lg font-semibold">{tr('Получено и потрачено')}</h2>
          <div className="flex flex-wrap gap-3 text-xs"><span className="text-success">● {tr('получено')}</span><span className="text-warning">● {tr('потрачено')}</span><span className="text-primary">● {tr('остаток')}</span></div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button size="icon" variant="outline" className="h-7 w-7" disabled={year <= 2000} aria-label={tr('Предыдущий год')} onClick={() => setYear(y => y - 1)}><ChevronLeft className="h-4 w-4" /></Button>
            <strong className="w-12 text-center tabular-nums">{year}</strong>
            <Button size="icon" variant="outline" className="h-7 w-7" disabled={year >= 2100} aria-label={tr('Следующий год')} onClick={() => setYear(y => y + 1)}><ChevronRight className="h-4 w-4" /></Button>
          </div>
          {view.months ? <span className="text-xs text-muted-foreground">{compact(yearReceived)} {tr('получено')} · {compact(yearSpent)} {tr('потрачено')}</span> : null}
        </div>
        {view.months == null ? <p role="alert" className="text-sm text-destructive">{tr('Не удалось загрузить показатели')}</p> : <div className="h-60 w-full min-w-0"><ResponsiveContainer width="100%" height="100%"><LineChart data={months} margin={{ left: 0, right: 8, top: 8, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="label" tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} />
          <YAxis width={52} tick={{ fill: 'var(--muted-foreground)', fontSize: 10 }} tickFormatter={value => compact(Number(value))} />
          <Tooltip formatter={(value: number, name: string) => [formatMoney(value), tr(name)]} contentStyle={{ background: 'var(--card)', color: 'var(--foreground)', borderColor: 'var(--border)' }} />
          <Line name="получено" dataKey="received" stroke="var(--success)" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
          <Line name="потрачено" dataKey="expenses" stroke="var(--warning)" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
          <Line name="остаток" dataKey="balance" stroke="var(--primary)" strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
        </LineChart></ResponsiveContainer></div>}
      </article>
    </div>

    {detail == null ? <>
      <p role="alert" className="text-sm text-destructive">{tr('Не удалось загрузить показатели')}</p>
      <Fallback3D note={reason => <article className={card}><h2 className="mb-2 text-lg font-semibold">{tr('Блоки в 3D')}</h2><p role="alert" className="text-sm text-destructive">{tr('Не удалось загрузить показатели')}</p><Reason text={reason} /></article>}><MonitoringTimeline blocks={blocks} detail={null} frame={view.frame} action={scheme} today={today ?? ''} sold={totals.revenue} received={totals.received} className={card} /></Fallback3D>
    </> : <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.7fr)_minmax(0,2fr)]">
      <article className={`${card} space-y-3 self-start`}>
        <h2 className="text-lg font-semibold">{tr('Ожидаемые поступления')}</h2>
        <PeriodControls period={expectedPeriod} label={periodLabel(expectedPeriod)} />
        <p className="text-right text-sm text-muted-foreground tabular-nums">{formatMoney(expectedRows.reduce((sum, row) => sum + row.amount, 0))}</p>
        {expectedRows.length ? <ul className="space-y-2.5">{expectedRows.map(row => <li key={row.label} className="space-y-1 text-sm">
          <div className="flex justify-between gap-2"><span className="capitalize">{row.label}</span><em className={`not-italic tabular-nums ${row.late ? 'text-destructive' : ''}`}>{num(row.amount)}</em></div>
          <div className="h-1.5 overflow-hidden rounded-full bg-muted"><div className={`h-full rounded-full ${row.late ? 'bg-destructive' : 'bg-success'}`} style={{ width: `${(row.amount / expectedMax) * 100}%` }} /></div>
        </li>)}</ul> : <p className="text-sm text-muted-foreground">{tr('Поступлений не ожидается')}</p>}
      </article>

      <div className="min-w-0 space-y-4">
        <article className={`${card} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{tr('Продажи')}</h2><PeriodControls period={salesPeriod} label={periodLabel(salesPeriod)} /></div>
          <p className="text-right text-sm text-muted-foreground tabular-nums">{salesRows.reduce((sum, row) => sum + row.count, 0)} {tr('договоров')} · {formatMoney(salesRows.reduce((sum, row) => sum + row.amount, 0))}</p>
          <Bars bars={salesBars} label={tr('Гистограмма продаж по датам договоров')} />
        </article>
        <article className={`${card} space-y-3`}>
          <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="text-lg font-semibold">{tr('Приход денег')}</h2><PeriodControls period={receiptsPeriod} label={periodLabel(receiptsPeriod)} /></div>
          <p className="text-right text-sm text-muted-foreground tabular-nums">{formatMoney(firstSum + repaymentSum)}</p>
          <Bars bars={receiptBars} label={tr('Гистограмма прихода денег по датам')} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
            <span className="flex flex-wrap gap-x-4"><span><span className="text-success">■</span> {tr('первый взнос')} <strong className="tabular-nums">{num(firstSum)}</strong></span><span><span className="text-warning">■</span> {tr('погашение')} <strong className="tabular-nums">{num(repaymentSum)}</strong></span></span>
            <span className="text-muted-foreground">{tr('столбцы — тыс. сом.')}</span>
          </div>
        </article>
      </div>

      <Fallback3D note={reason => <article className={`${card} lg:col-span-2 2xl:col-span-1`}><h2 className="mb-2 text-lg font-semibold">{tr('Блоки в 3D')}</h2><p role="alert" className="text-sm text-destructive">{tr('Не удалось загрузить показатели')}</p><Reason text={reason} /></article>}><MonitoringTimeline blocks={blocks} detail={detail} frame={view.frame} action={scheme} today={today ?? ''} sold={totals.revenue} received={totals.received} className={`${card} lg:col-span-2 2xl:col-span-1`} /></Fallback3D>
    </div>}
  </section>;
}
