import { Hammer, Layers } from 'lucide-react';
import { useT } from '@/lib/i18n';
import type { Scene3D } from '@/lib/monitoring-3d-model';

/** What a click on the picture marks: nothing, a wall, or a poured piece of the frame. */
export type Marking = false | 'walls' | 'frame';

const pill = 'rounded-full border border-border bg-background/90 px-3 py-1 text-xs font-medium tabular-nums text-foreground shadow-sm';

/** Counters of built walls and poured frame pieces, the two marking switches and the hint of the switch that is on. */
export function MarkControls({ scene, marking, onChange, canMark }: { scene: Scene3D; marking: Marking; onChange: (next: Marking) => void; canMark: boolean }) {
  const { tr } = useT();
  const button = (mode: 'walls' | 'frame', label: string) => {
    const on = marking === mode;
    const Icon = mode === 'walls' ? Hammer : Layers;
    return <button type="button" data-testid={mode === 'walls' ? 'mark-walls' : 'mark-frame'} aria-pressed={on} onClick={() => onChange(on ? false : mode)} className={`flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-medium shadow-sm transition-opacity hover:opacity-80 ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background/90 text-foreground'}`}>
      <Icon className="h-4 w-4" />{tr(on ? 'Готово' : label)}
    </button>;
  };
  return <>
    <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-col items-start gap-1.5 [&>button]:pointer-events-auto">
      {scene.wallsTotal ? <p data-testid="walls-count" className={pill}>{tr('Стены')}: {scene.wallsDone} / {scene.wallsTotal}</p> : null}
      {scene.frameParts.length ? <p data-testid="frame-count" className={pill}>{tr('Монолит')}: {scene.frameDone} / {scene.frameParts.length}</p> : null}
      {canMark ? button('walls', 'Отметить стены') : null}
      {canMark && scene.frameParts.length ? button('frame', 'Отметить монолит') : null}
    </div>
    {marking ? <p className="pointer-events-none absolute left-1/2 top-3 z-10 w-max max-w-[50%] -translate-x-1/2 rounded-xl border border-border bg-background/90 px-3 py-1 text-center text-xs text-foreground shadow-sm">{tr(marking === 'walls' ? 'Нажмите на стену, чтобы отметить её построенной; ещё раз — снять отметку.' : 'Нажмите на колонну, стену ядра или плиту этажа, чтобы отметить её залитой; ещё раз — снять отметку.')}</p> : null}
  </>;
}
