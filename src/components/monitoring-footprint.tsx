import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, ScanLine, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isAiServiceFailure } from '@/lib/ai-service-errors';
import type { Footprint } from '@/lib/footprint';
import { recognizeFootprint, saveFootprint } from '@/lib/footprint.functions';
import { useT } from '@/lib/i18n';

type Point = [number, number];
const BOX: Point[] = [[0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8]];

/** Shrinks the chosen picture in the browser so only a light copy travels to the recogniser. */
async function readPicture(file: File): Promise<{ url: string; aspect: number }> {
  const source = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = source;
    await image.decode();
    const scale = Math.min(1, 1400 / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('canvas');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return { url: canvas.toDataURL('image/jpeg', 0.85), aspect: Math.min(5, Math.max(0.2, canvas.width / canvas.height)) };
  } finally { URL.revokeObjectURL(source); }
}

/** Owner uploads a plan of a block, the outline is recognised, corrected by dragging its corners and saved for the 3D picture. */
export function MonitoringFootprint({ blocks, outlines }: { blocks: { id: string; name: string }[]; outlines: Record<string, Footprint> | null }) {
  const { tr } = useT();
  const client = useQueryClient();
  const recognise = useServerFn(recognizeFootprint);
  const save = useServerFn(saveFootprint);
  const [open, setOpen] = useState(false);
  const [blockId, setBlockId] = useState('');
  const [picture, setPicture] = useState<string | null>(null);
  const [aspect, setAspect] = useState(1);
  const [points, setPoints] = useState<Point[] | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const board = useRef<SVGSVGElement>(null);
  const dragging = useRef<number | null>(null);
  const current = blockId || blocks[0]?.id || '';
  const saved = outlines?.[current] ?? null;

  const pick = (id: string) => {
    const outline = outlines?.[id] ?? null;
    setBlockId(id); setPicture(null); setNote(null);
    setPoints(outline ? outline.points : null);
    setAspect(outline?.aspect ?? 1);
  };
  const toggle = (next: boolean) => { setOpen(next); if (next) pick(current); };

  const choose = async (file: File | undefined) => {
    if (!file || !current) return;
    setReading(true); setNote(null);
    let shown = false;
    try {
      const shrunk = await readPicture(file);
      setPicture(shrunk.url); setAspect(shrunk.aspect); setPoints(null);
      shown = true;
      const result = await recognise({ data: { project_id: current, image: shrunk.url, aspect: shrunk.aspect } });
      if (result.footprint) setPoints(result.footprint.points);
      else { setPoints(BOX); setNote(tr('Контур здания на схеме не распознан. Передвиньте точки на углы здания вручную.')); }
    } catch (error) {
      // The picture stays on screen, so the owner can still mark the corners by hand.
      if (shown) setPoints(BOX);
      setNote(error instanceof Error && (isAiServiceFailure(error) || /соҳиби ширкат|Блок ёфт нашуд/.test(error.message)) ? error.message : tr('Не удалось распознать схему. Выберите изображение JPG или PNG и попробуйте ещё раз.'));
    } finally { setReading(false); }
  };

  const store = useMutation({
    mutationFn: (footprint: Footprint | null) => save({ data: { project_id: current, footprint } }),
    onSuccess: async (_result, footprint) => {
      await client.invalidateQueries({ queryKey: ['block-monitoring'] });
      toast.success(tr(footprint ? '3D блока построено по схеме' : 'Схема убрана, блок показан в стандартном виде'));
      setOpen(false);
    },
    onError: error => toast.error(error instanceof Error ? error.message : tr('Не удалось сохранить схему')),
  });

  const locate = (event: ReactPointerEvent): Point | null => {
    const rect = board.current?.getBoundingClientRect();
    if (!rect?.width || !rect.height) return null;
    return [Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width)), Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height))];
  };
  const move = (event: ReactPointerEvent) => {
    const index = dragging.current;
    const spot = index == null ? null : locate(event);
    if (index == null || !spot) return;
    setPoints(list => list ? list.map((point, i) => i === index ? spot : point) : list);
  };
  const W = aspect * 1000;
  const radius = Math.max(W, 1000) / 70;

  return <Dialog open={open} onOpenChange={toggle}>
    <DialogTrigger asChild><Button size="sm" variant="outline" className="h-7 gap-1.5 px-2.5"><ScanLine className="h-3.5 w-3.5" />{tr('Схема')}</Button></DialogTrigger>
    <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
      <DialogHeader>
        <DialogTitle>{tr('3D по схеме блока')}</DialogTitle>
        <DialogDescription>{tr('Загрузите план блока (вид сверху). Программа распознает контур здания, вы поправите точки и сохраните — 3D будет построено по этому контуру.')}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={current} onValueChange={pick}>
          <SelectTrigger className="h-9 w-56" aria-label={tr('Блок')}><SelectValue /></SelectTrigger>
          <SelectContent>{blocks.map(block => <SelectItem key={block.id} value={block.id}>{block.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button asChild variant="outline" size="sm" className="h-9 cursor-pointer gap-1.5" disabled={reading}>
          <label>
            {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {tr(reading ? 'Распознаём…' : 'Загрузить схему')}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={reading} onChange={event => { void choose(event.target.files?.[0]); event.target.value = ''; }} />
          </label>
        </Button>
        <span className="text-xs text-muted-foreground">{tr(saved ? 'Схема сохранена' : 'Схемы нет — стандартный вид')}</span>
      </div>
      {note ? <p role="alert" className="text-sm text-destructive">{note}</p> : null}
      {points ? <>
        <div className="relative mx-auto w-full overflow-hidden rounded-xl border border-border bg-muted/40" style={{ aspectRatio: String(aspect), maxHeight: '55vh', maxWidth: `calc(55vh * ${aspect})` }}>
          {picture ? <img src={picture} alt={tr('Загруженная схема')} className="absolute inset-0 h-full w-full select-none" draggable={false} /> : null}
          <svg ref={board} viewBox={`0 0 ${W} 1000`} preserveAspectRatio="none" className="absolute inset-0 h-full w-full touch-none" onPointerMove={move} onPointerUp={() => { dragging.current = null; }} onPointerLeave={() => { dragging.current = null; }}>
            <polygon points={points.map(([x, y]) => `${x * W},${y * 1000}`).join(' ')} fill="rgba(227,154,45,0.22)" stroke="#e39a2d" strokeWidth={radius / 3} strokeLinejoin="round" />
            {points.map(([x, y], i) => {
              const next = points[(i + 1) % points.length] ?? [x, y];
              return <circle key={`m${i}`} cx={((x + next[0]) / 2) * W} cy={((y + next[1]) / 2) * 1000} r={radius * 0.55} fill="#fff" stroke="#e39a2d" strokeWidth={radius / 5} className="cursor-copy" opacity={0.85}
                onPointerDown={event => { event.preventDefault(); if (points.length >= 60) return; setPoints(list => list ? [...list.slice(0, i + 1), [(x + next[0]) / 2, (y + next[1]) / 2], ...list.slice(i + 1)] : list); dragging.current = i + 1; }} />;
            })}
            {points.map(([x, y], i) => <circle key={`p${i}`} data-testid="footprint-corner" cx={x * W} cy={y * 1000} r={radius} fill="#e39a2d" stroke="#fff" strokeWidth={radius / 4} className="cursor-grab"
              onPointerDown={event => { event.preventDefault(); dragging.current = i; }}
              onDoubleClick={() => setPoints(list => list && list.length > 3 ? list.filter((_, index) => index !== i) : list)} />)}
          </svg>
        </div>
        <p className="text-xs text-muted-foreground">{tr('Тяните оранжевые точки на углы здания. Белая точка на стороне добавляет угол, двойной щелчок по углу убирает его.')}</p>
      </> : <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{tr('Выберите блок и загрузите изображение плана (JPG или PNG).')}</p>}
      <div className="flex flex-wrap justify-between gap-2">
        {saved ? <Button variant="ghost" size="sm" className="gap-1.5 text-destructive" disabled={store.isPending} onClick={() => store.mutate(null)}><Trash2 className="h-4 w-4" />{tr('Убрать схему')}</Button> : <span />}
        <Button disabled={!points || store.isPending || reading} onClick={() => points && store.mutate({ points, aspect })}>{store.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{tr('Сохранить и построить 3D')}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
