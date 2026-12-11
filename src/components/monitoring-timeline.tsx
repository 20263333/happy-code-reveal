import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ClientOnly } from '@tanstack/react-router';
import { Pause, Play, RotateCw } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { draw3DProblem, Fallback3D } from './3d/draw-guard';
import Monitoring2D from './monitoring-2d';
import { wallMarksAt } from '@/lib/wall-marks';
import { WALL_COLORS } from '@/lib/monitoring-3d-model';
import { frameStages, monthRange, PIT_STAGES, stageShare, stagesAt, WALL_STAGES, weightedProgress, type MonitoringBlock, type MonitoringDetail, type MonitoringFrame, type StageUpdate } from '@/lib/block-monitoring';

const Monitoring3D = lazy(() => import('./monitoring-3d'));
const compact = (value: number) => value.toLocaleString('ru-RU', { notation: 'compact', maximumFractionDigits: 1 });

const NO_SALES: MonitoringDetail['sales'] = [];
const NO_RECEIPTS: MonitoringDetail['receipts'] = [];

/** 3D frame of the blocks with a month slider that replays sales, receipts and recorded construction progress. */
export function MonitoringTimeline({ blocks, detail, frame: source, today, sold, received, className, action }: {
  blocks: MonitoringBlock[]; detail: MonitoringDetail | null; frame: MonitoringFrame; today: string; sold: number | null; received: number | null; className: string; action?: ReactNode;
}) {
  const { tr, lang } = useT();
  const now = today.slice(0, 7);
  const updates = source.updates;
  const sales = detail?.sales ?? NO_SALES;
  const receipts = detail?.receipts ?? NO_RECEIPTS;
  const months = useMemo(() => {
    const starts = [sales[0]?.date, receipts[0]?.date, ...(updates ?? []).map(update => update.date)]
      .flatMap(date => date ? [date.slice(0, 7)] : []).filter(month => month <= now).sort();
    return monthRange(starts[0] ?? now, now);
  }, [sales, receipts, updates, now]);
  const last = months.length - 1;
  const [picked, setPicked] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // The picture turns by itself; the button stops it, and it stays still for people who asked for less motion.
  const [turning, setTurning] = useState(false);
  useEffect(() => { setProblem(draw3DProblem()); setTurning(!window.matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  const index = picked == null ? last : Math.min(picked, last);
  const month = months[index] ?? now;
  const isNow = index === last;
  useEffect(() => {
    if (!playing) return;
    if (index >= last) { setPlaying(false); return; }
    const timer = window.setTimeout(() => setPicked(index + 1), 900);
    return () => window.clearTimeout(timer);
  }, [playing, index, last]);

  const shown = blocks.map(block => !block.stages ? null : isNow ? block.stages : updates ? stagesAt(block.stages, updates, month) : null);
  const frames = shown.map(stages => stages ? weightedProgress(frameStages(stages)) : null);
  const pits = shown.map(stages => stages ? stageShare(stages, PIT_STAGES) : null);
  const walls = shown.map(stages => stages ? stageShare(stages, WALL_STAGES) : null);
  const mean = (values: (number | null)[]) => { const known = values.flatMap(value => value == null ? [] : [value]); return known.length ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length) : null; };
  // A block without floors is still drawn as an empty plot with its name, so no block disappears from the picture.
  const floors = source.floors;
  const models = floors ? blocks.map((block, i) => ({ id: block.id, name: block.name, floors: floors[block.id] ?? 0, outline: source.outlines?.[block.id] ?? null, position: source.placements?.[block.id] ?? null, units: block.stats?.apartmentsTotal ?? 0, progress: frames[i] ?? null, pit: pits[i] ?? null, walls: walls[i] ?? null, marks: ((own) => own ? (isNow ? own : wallMarksAt(own, month)) : null)(source.marks?.[block.id]) })) : [];
  // Without graphics acceleration the same model is painted on a plain canvas; the browser's reason stays in the hint.
  const noDraw = (reason: string) => <div className="relative h-full w-full">
    <Fallback3D note={() => <p role="alert" className="p-4 text-sm text-destructive">{tr('Этот браузер не смог показать 3D. Обновите страницу или откройте в другом браузере.')}</p>}><Monitoring2D blocks={models} spinning={playing || turning} /></Fallback3D>
    <p className="pointer-events-none absolute inset-x-0 bottom-1 px-3 text-center text-[11px] text-muted-foreground" title={reason} data-testid="monitoring-3d-reason">{tr('Упрощённый вид: в этом браузере выключена 3D-графика.')}</p>
  </div>;
  const empty = floors ? blocks.filter(block => !floors[block.id]).map(block => block.name) : [];
  const known = frames.flatMap(value => value == null ? [] : [value]);
  const frame = known.length ? Math.round(known.reduce((sum, value) => sum + value, 0) / known.length) : null;
  const upTo = <T extends { date: string }>(rows: T[], pick: (row: T) => number) => rows.reduce((sum, row) => row.date.slice(0, 7) <= month ? sum + pick(row) : sum, 0);
  const soldShown = isNow && sold != null ? sold : detail ? upTo(sales, row => row.amount) : null;
  const receivedShown = isNow && received != null ? received : detail ? upTo(receipts, row => row.first + row.repayment) : null;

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
      <div className="flex min-w-0 items-center gap-2"><span className="truncate text-xs text-muted-foreground">{blocks.map(block => block.name).join(' · ')}</span>{action}</div>
    </div>
    <div className="relative">
    {models.length ? <button type="button" onClick={() => setTurning(value => !value)} aria-pressed={turning} aria-label={tr(turning ? 'Остановить вращение' : 'Вращать автоматически')} title={tr(turning ? 'Остановить вращение' : 'Вращать автоматически')} className="absolute right-2 top-2 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/85 text-foreground shadow-sm transition-opacity hover:opacity-80">
      {turning ? <Pause className="h-4 w-4" /> : <RotateCw className="h-4 w-4" />}
    </button> : null}
    <div className="h-[380px] w-full shrink-0 touch-none sm:h-[520px] overflow-hidden rounded-xl bg-linear-to-b from-muted/10 to-muted/50" role="group" aria-label={tr('Общая 3D-модель блоков. Вращайте мышью или пальцем, приближайте колёсиком.')}>
      {models.length
        ? <ClientOnly fallback={null}><Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">{tr('Загрузка данных…')}</p>}>{problem === null ? <Fallback3D note={noDraw}><Monitoring3D blocks={models} spinning={playing || turning} /></Fallback3D> : noDraw(problem)}</Suspense></ClientOnly>
        : <p role="alert" className="p-4 text-sm text-destructive">{tr('Не удалось прочитать этажи блоков')}</p>}
    </div>
    </div>
    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
      <span>{tr('Продано')} <strong className="text-foreground tabular-nums">{soldShown == null ? '—' : compact(soldShown)}</strong></span>
      <span>{tr('Получено')} <strong className="text-foreground tabular-nums">{receivedShown == null ? '—' : compact(receivedShown)}</strong></span>
      <span>{tr('Каркас готов')} <strong className="text-foreground tabular-nums">{frame == null ? '—' : `${frame}%`}</strong></span>
      {mean(pits) == null ? null : <span>{tr('Котлован и фундамент')} <strong className="text-foreground tabular-nums">{mean(pits)}%</strong></span>}
      {mean(walls) == null ? null : <span>{tr('Стены')} <strong className="text-foreground tabular-nums">{mean(walls)}%</strong></span>}
      <span className="flex flex-wrap gap-x-3"><span><span className="text-muted-foreground">■</span> {tr('построено')}</span><span><span className="text-warning">■</span> {tr('в работе')}</span><span><span className="opacity-40">□</span> {tr('впереди')}</span><span><span style={{ color: WALL_COLORS.built }}>■</span> {tr('стены')}</span></span>
    </div>
    {empty.length ? <p className="text-xs text-muted-foreground">{tr('Этажи ещё не добавлены')}: {empty.join(', ')}</p> : null}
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
