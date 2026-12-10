import { lazy, Suspense, useEffect, useState } from 'react';
import { ClientOnly } from '@tanstack/react-router';
import { Pause, RotateCw } from 'lucide-react';
import { useT } from '@/lib/i18n';
import { draw3DProblem, Fallback3D } from './3d/draw-guard';
import Monitoring2D from './monitoring-2d';
import type { Block3D } from '@/lib/monitoring-3d-model';
import type { MarkRequest } from '@/lib/wall-marks';

const Monitoring3D = lazy(() => import('./monitoring-3d'));

/** Combined frame of the shown blocks; falls back to the flat drawing when the browser has 3D graphics switched off. */
export function Construction3D({ blocks, onMark }: { blocks: Block3D[] | null; onMark?: ((request: MarkRequest) => void) | undefined }) {
  const { tr } = useT();
  const [problem, setProblem] = useState<string | null>(null);
  const [turning, setTurning] = useState(false);
  useEffect(() => { setProblem(draw3DProblem()); setTurning(!window.matchMedia('(prefers-reduced-motion: reduce)').matches); }, []);
  const flat = (reason: string) => <div className="relative h-full w-full">
    <Fallback3D note={() => <p role="alert" className="p-4 text-sm text-destructive">{tr('Этот браузер не смог показать 3D. Обновите страницу или откройте в другом браузере.')}</p>}><Monitoring2D blocks={blocks ?? []} spinning={turning} onMark={onMark} /></Fallback3D>
    <p className="pointer-events-none absolute inset-x-0 bottom-1 px-3 text-center text-[11px] text-muted-foreground" title={reason} data-testid="construction-3d-reason">{tr('Упрощённый вид: в этом браузере выключена 3D-графика.')}</p>
  </div>;
  return <section aria-label={tr('Общая 3D-модель блоков')} className="rounded-2xl border border-border bg-card/70 p-4">
    <h2 className="break-words text-base font-semibold">{blocks?.length ? blocks.map(block => block.name).join(' + ') : tr('Блоки в 3D')}</h2>
    <div className="relative">
    {blocks?.length ? <button type="button" onClick={() => setTurning(value => !value)} aria-pressed={turning} aria-label={tr(turning ? 'Остановить вращение' : 'Вращать автоматически')} title={tr(turning ? 'Остановить вращение' : 'Вращать автоматически')} className="absolute right-2 top-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background/85 text-foreground shadow-sm transition-opacity hover:opacity-80">
      {turning ? <Pause className="h-4 w-4" /> : <RotateCw className="h-4 w-4" />}
    </button> : null}
    <div className="mt-2 h-[360px] w-full touch-none overflow-hidden rounded-xl sm:h-[460px]" role="group" aria-label={tr('Общая 3D-модель блоков. Вращайте мышью или пальцем, приближайте колёсиком.')}>
      {blocks?.length
        ? <ClientOnly fallback={null}><Suspense fallback={<p role="status" className="p-4 text-sm text-muted-foreground">{tr('Загрузка данных…')}</p>}>{problem === null ? <Fallback3D note={flat}><Monitoring3D blocks={blocks} spinning={turning} onMark={onMark} /></Fallback3D> : flat(problem)}</Suspense></ClientOnly>
        : <p role="alert" className="p-4 text-sm text-destructive">{tr('Не удалось прочитать этажи блоков')}</p>}
    </div>
    </div>
  </section>;
}
