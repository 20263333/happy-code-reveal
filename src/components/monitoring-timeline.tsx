import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { ClientOnly } from '@tanstack/react-router';
import { Pause, Play } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { frameStages, monthRange, stagesAt, weightedProgress, type MonitoringBlock, type MonitoringDetail, type StageUpdate } from '@/lib/block-monitoring';

const Monitoring3D = lazy(() => import('./monitoring-3d'));
const compact = (value: number) => value.toLocaleString('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });

/** 3D frame of the blocks with a month slider that replays sales, receipts and recorded construction progress. */
export function MonitoringTimeline({ blocks, detail, today, sold, received, className }: {
  blocks: MonitoringBlock[]; detail: MonitoringDetail; today: string; sold: number | null; received: number | null; className: string;
}) {
  const { tr, lang } = useT();
  const now = today.slice(0, 7);
  const updates = detail.updates;
  const months = useMemo(() => {
    const starts = [detail.sales[0]?.date, detail.receipts[0]?.date, ...(updates ?? []).map(update => update.date)]
      .flatMap(date => date ? [date.slice(0, 7)] : []).filter(month => month <= now).sort();
    return monthRange(starts[0] ?? now, now);
  }, [detail.sales, detail.receipts, updates, now]);
  const last = months.length - 1;
  const [picked, setPicked] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const index = picked == null ? last : Math.min(picked, last);
  const month = months[index] ?? now;
  const isNow = index === last;
  useEffect(() => {
    if (!playing) return;
    if (index >= last) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setPicked(index + 1), 900);
    return () => window.clearTimeout(timer);
  }, [playing, index, last]);

  const frames = blocks.map(block => {
    if (!block.stages) return null;
    if (isNow) return weightedProgress(frameStages(block.stages));
    return updates ? weightedProgress(frameStages(stagesAt(block.stages, updates, month))) : null;
  });
  const models = blocks.flatMap((block, i) => {
    const floors = detail.blocks[block.id]?.floors ?? 0;
    return floors > 0 ? [{ id: block.id, name: block.name, floors, units: block.stats?.apartmentsTotal ?? 0, progress: frames[i] ?? null }] : [];
  });
  const known = frames.flatMap(value => value == null ? [] : [value]);
  const frame = known.length ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length) : null;
  const upTo = <T extends { date: string }>(rows: T[], pick: (row: T) => number) => rows.reduce((sum, row) => row.date.slice(0, 7) <= month ? sum + pick(row) : sum, 0);
  const soldShown = isNow && sold != null ? sold : upTo(detail.sales, row => row.amount);
  const receivedShown = isNow && received != null ? received : upTo(detail.receipts, row => row.first + row.repayment);

  const stageNames = new Map(blocks.flatMap(block => (block.stages ?? []).map(stage => [stage.id, `${block.name} · ${stage.name}`] as const)));
  const latest = new Map<string, StageUpdate>();
  for (const update of updates ?? []) {
    if (update.date.slice(0, 7) !== month) continue;
    const previous = latest.get(update.stage_id);
    if (!previous || previous.date <= update.date) latest.set(update.stage_id, update);
  }
  const work = Array.from(latest.values()).flatMap(update => { const name = stageNames.get(update.stage_id); return name ? [`${name} · ${update.progress}%`] : []; });
  const label = `${new Date(2024, Number(month.slice(5, 7)) - 1, 1).toLocaleDateString(lang === 'tg' ? 'tg-TJ' : 'ru-RU', { month: 'long' })} ${month.slice(0, 4)}`;
  const years = months.flatMap((item, i) => i === 0 || item.endsWith('-01') ? [{ year: item.slice(0, 4), left: last ? (i / last) * 100 : 0 }] : []);
  const toggle = () => {
    if (playing) return setPlaying(false);
    if (isNow) setPicked(0);
    setPlaying(true);
  };

  return <article className={`${className} flex flex-col gap-3`}>
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">{tr('Блоки в 3D')}</h2>
      <span className="truncate text-xs text-muted-foreground">{blocks.map(block => block.name).join(' · ')}</span>
    </div>
    <div className="h-[380px] w-full shrink-0 touch-none sm:h-[520px] overflow-hidden rounded-xl bg-linear-to-b from-muted/10 to-muted/50" role="img" aria-label={tr('Общая 3D-модель блоков. Вращайте мышью или пальцем, приближайте колёсиком.')}>
      {models.length
        ? <ClientOnly fallback={null}><Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">{tr('Загрузка данных…')}</p>}><Monitoring3D blocks={models} spinning={playing} /></Suspense></ClientOnly>
        : <p className="p-4 text-sm text-muted-foreground">{tr('В блоках пока нет этажей')}</p>}
    </div>
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
      <span>{tr('Продано')} <strong className="text-foreground tabular-nums">{compact(soldShown)}</strong></span>
      <span>{tr('Получено')} <strong className="text-foreground tabular-nums">{compact(receivedShown)}</strong></span>
      <span>{tr('Каркас готов')} <strong className="text-foreground tabular-nums">{frame == null ? '—' : `${frame}%`}</strong></span>
      <span className="flex flex-wrap gap-x-3"><span><span className="text-muted-foreground">■</span> {tr('построено')}</span><span><span className="text-warning">■</span> {tr('в работе')}</span><span><span className="opacity-40">□</span> {tr('впереди')}</span></span>
    </div>
    <p className="text-xs text-warning-foreground">{updates == null && !isNow ? tr('История хода строительства недоступна') : work.length ? `${tr('В этом месяце')}: ${work.slice(0, 4).join('; ')}${work.length > 4 ? ` +${work.length - 4}` : ''}` : tr('В этом месяце работы не отмечены.')}</p>
    <div className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-3 sm:grid-cols-[auto_minmax(0,1fr)_auto]">
      <button type="button" onClick={toggle} disabled={last < 1} aria-label={tr(playing ? 'Остановить' : 'Показать, как строились блоки')} title={tr(playing ? 'Остановить' : 'Показать, как строились блоки')} className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40">
        {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </button>
      <div className="min-w-0 pt-2">
        <input type="range" min={0} max={Math.max(1, last)} step={1} value={last < 1 ? 1 : index} disabled={last < 1} aria-label={tr('Месяц')} aria-valuetext={label}
          onChange={event => { setPlaying(false); setPicked(Number(event.target.value)); }} className="block h-2 w-full cursor-pointer accent-success" />
        <div className="relative mt-1 h-4 text-[10px] text-muted-foreground">{years.map(item => <span key={item.year} className="absolute" style={{ left: `${Math.min(item.left, 92)}%` }}>{item.year}</span>)}</div>
      </div>
      <strong className="col-span-2 text-sm capitalize sm:col-span-1 sm:pt-1.5">{label}{isNow ? <small className="font-semibold normal-case text-success"> · {tr('сейчас')}</small> : null}</strong>
    </div>
  </article>;
}
