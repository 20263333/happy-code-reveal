import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Loader2, Move, RotateCcw, ScanLine, Trash2, Upload } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FootprintEditor } from '@/components/footprint-editor';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { isAiServiceFailure } from '@/lib/ai-service-errors';
import type { BlockPosition, Footprint, PlanWall } from '@/lib/footprint';
import { nearestBuilding, siteLayout, type Block3D } from '@/lib/monitoring-3d-model';

import { recognizeFootprint, saveFootprint } from '@/lib/footprint.functions';
import { useT } from '@/lib/i18n';
const num = (value: number) => value.toLocaleString('ru-RU', { maximumFractionDigits: 2 });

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

/** Owner uploads a plan, corrects its recognised outline and individual walls, then saves them for the 3D picture. */
export function MonitoringFootprint({ blocks, outlines, placements, site }: { blocks: { id: string; name: string }[]; outlines: Record<string, Footprint> | null; placements: Record<string, BlockPosition> | null; /** Floors and flats of every shown block, for the distance to the nearest building; absent when floors could not be read. */ site?: Block3D[] | null }) {
  const { tr } = useT();
  const client = useQueryClient();
  const recognise = useServerFn(recognizeFootprint);
  const save = useServerFn(saveFootprint);
  const [open, setOpen] = useState(false);
  const [blockId, setBlockId] = useState('');
  const [picture, setPicture] = useState<string | null>(null);
  const [aspect, setAspect] = useState(1);
  const [points, setPoints] = useState<Point[] | null>(null);
  const [walls, setWalls] = useState<PlanWall[]>([]);
  const [position, setPosition] = useState<BlockPosition>({ x: 0, z: 0 });
  const [note, setNote] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const current = blockId || blocks[0]?.id || '';
  const saved = outlines?.[current] ?? null;
  const placed = placements?.[current] ?? null;
  // The distance follows the X/Z being typed, before saving.
  const near = site && site.length > 1 ? nearestBuilding(siteLayout(site.map(block => block.id === current ? { ...block, position } : block)), current) : null;

  const pick = (id: string) => {
    const outline = outlines?.[id] ?? null;
    setBlockId(id); setPicture(null); setNote(null);
    setPoints(outline ? outline.points : null);
    setWalls(outline?.walls ?? []);
    setAspect(outline?.aspect ?? 1);
    setPosition(placements?.[id] ?? outline?.position ?? { x: 0, z: 0 });
  };
  const toggle = (next: boolean) => { setOpen(next); if (next) pick(current); };

  const choose = async (file: File | undefined) => {
    if (!file || !current) return;
    setReading(true); setNote(null);
    let shown = false;
    try {
      const shrunk = await readPicture(file);
      setPicture(shrunk.url); setAspect(shrunk.aspect); setPoints(null); setWalls([]);
      shown = true;
      const result = await recognise({ data: { project_id: current, image: shrunk.url, aspect: shrunk.aspect } });
      if (result.footprint) {
        setPoints(result.footprint.points);
        setWalls(result.footprint.walls ?? []);
        if (!result.footprint.walls?.length) setNote(tr('Контур распознан, но стены не найдены. Добавьте их кнопкой «Добавить стену».'));
      } else { setPoints(BOX); setNote(tr('Контур здания на схеме не распознан. Передвиньте точки на углы здания вручную.')); }
    } catch (error) {
      // The picture stays on screen, so the owner can still mark the outline and walls by hand.
      if (shown) setPoints(BOX);
      setNote(error instanceof Error && (isAiServiceFailure(error) || /соҳиби ширкат|Блок ёфт нашуд/.test(error.message)) ? error.message : tr('Не удалось распознать схему. Выберите изображение JPG или PNG и попробуйте ещё раз.'));
    } finally { setReading(false); }
  };

  const store = useMutation({
    mutationFn: (footprint: Footprint | null) => save({ data: { project_id: current, footprint } }),
    onSuccess: async (_result, footprint) => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ['block-monitoring'] }),
        client.invalidateQueries({ queryKey: ['construction-site'] }),
        client.invalidateQueries({ queryKey: ['block-card'] }),
      ]);
      toast.success(tr(!footprint || (saved && !footprint.points.length) ? 'Схема убрана, блок показан в стандартном виде' : footprint.points.length ? '3D блока построено по схеме' : 'Позиция блока сохранена'));
      setOpen(false);
    },
    onError: error => toast.error(error instanceof Error ? error.message : tr('Не удалось сохранить схему')),
  });

  return <Dialog open={open} onOpenChange={toggle}>
    <div className="flex shrink-0 gap-1">
      <DialogTrigger asChild><Button size="sm" variant="outline" className="h-7 gap-1.5 px-2.5"><Move className="h-3.5 w-3.5" />{tr('Расположение')}</Button></DialogTrigger>
      <DialogTrigger asChild><Button size="sm" variant="outline" className="h-7 gap-1.5 px-2.5"><ScanLine className="h-3.5 w-3.5" />{tr('Схема')}</Button></DialogTrigger>
    </div>
    <DialogContent className="flex h-[96dvh] max-h-[96dvh] w-[96vw] max-w-none flex-col gap-3 overflow-hidden p-3 sm:p-5">
      <DialogHeader>
        <DialogTitle>{tr('Расположение и схема блока')}</DialogTitle>
        <DialogDescription className="sr-only">{tr('Загрузите план блока. Программа распознает контур и каждую стену; вы можете исправить их перед сохранением 3D.')}</DialogDescription>
      </DialogHeader>
      <div className="flex flex-wrap items-center gap-2">
        <Select value={current} onValueChange={pick}>
          <SelectTrigger className="h-9 w-56 max-w-full" aria-label={tr('Блок')}><SelectValue /></SelectTrigger>
          <SelectContent>{blocks.map(block => <SelectItem key={block.id} value={block.id}>{block.name}</SelectItem>)}</SelectContent>
        </Select>
        <Button asChild variant="outline" size="sm" className="h-9 cursor-pointer gap-1.5" disabled={reading}>
          <label>
            {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
            {tr(reading ? 'Распознаём…' : 'Загрузить схему')}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={reading} onChange={event => { void choose(event.target.files?.[0]); event.target.value = ''; }} />
          </label>
        </Button>
        <span className="text-xs text-muted-foreground">{saved?.walls?.length ? `${tr('Схема сохранена')} · ${tr('Стены')}: ${saved.walls.length}` : tr(saved ? 'Схема сохранена' : placed && (placed.x !== 0 || placed.z !== 0) ? 'Позиция блока сохранена' : 'Схемы нет — стандартный вид')}</span>
      </div>
      <div className="grid shrink-0 gap-2 rounded-lg border border-border bg-muted/30 p-3 sm:grid-cols-[minmax(0,1fr)_100px_100px_100px_auto] sm:items-end">
        <div className="min-w-0">
          <strong className="text-sm">{tr('Расположение блока в 3D')}</strong>
          <p className="text-xs text-muted-foreground">{tr('Автоматический зазор между площадками — 50 см. Изменяя X или Z, можно состыковать блоки вплотную (0 м).')}</p>
        </div>
        <label className="grid gap-1 text-xs text-muted-foreground">{tr('X (влево — вправо)')}, м
          <Input type="number" min={-500} max={500} step={0.5} value={position.x} aria-label={tr('Сдвиг блока X, метры')} onChange={event => setPosition(old => ({ ...old, x: Number(event.target.value) }))} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">{tr('Z (назад — вперёд)')}, м
          <Input type="number" min={-500} max={500} step={0.5} value={position.z} aria-label={tr('Сдвиг блока Z, метры')} onChange={event => setPosition(old => ({ ...old, z: Number(event.target.value) }))} />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">{tr('Угол поворота')}, °
          <Input type="number" min={-180} max={180} step={1} value={position.angle ?? 0} aria-label={tr('Угол поворота блока, градусы')} onChange={event => setPosition(old => ({ ...old, angle: Math.max(-180, Math.min(180, Number(event.target.value))) }))} />
        </label>
        <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={position.x === 0 && position.z === 0 && !position.angle} onClick={() => setPosition({ x: 0, z: 0 })}><RotateCcw className="h-3.5 w-3.5" />{tr('Автоматическое место')}</Button>
      </div>
      {near ? <p data-testid="nearest-building" role={near.gap < 0 ? 'alert' : 'status'} className={`shrink-0 text-sm ${near.gap < 0 ? 'font-semibold text-destructive' : 'text-muted-foreground'}`}>{near.gap < 0 ? `${tr('Здания заходят друг в друга')}: ${near.name}, ${num(-near.gap)} м` : `${tr('До ближайшего здания')} (${near.name}): ${num(near.gap)} м${near.gap === 0 ? ` — ${tr('вплотную')}` : ''}`}<span className="block text-xs font-normal text-muted-foreground">{tr('Расстояние считается между самими зданиями по их габаритам, а не между площадками.')}</span></p> : null}
      {note ? <p role="alert" className="max-h-20 shrink-0 overflow-y-auto text-sm text-destructive">{note}</p> : null}
      {picture || points ? <FootprintEditor key={`${current}-${picture ?? 'saved'}`} picture={picture} aspect={aspect} points={points ?? []} walls={walls} onChange={setPoints} onWallsChange={setWalls} />
        : <p className="flex min-h-0 flex-1 items-center justify-center rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">{tr('Для разделения блоков измените X или Z и сохраните. Загружайте план (JPG или PNG), только если нужно изменить форму здания.')}</p>}
      <div className="flex flex-wrap justify-between gap-2">
        {saved ? <Button variant="ghost" size="sm" className="gap-1.5 text-destructive" disabled={store.isPending} onClick={() => store.mutate(position.x !== 0 || position.z !== 0 || !!position.angle ? { points: [], walls: [], aspect, position } : null)}><Trash2 className="h-4 w-4" />{tr('Убрать схему')}</Button> : <span />}
        <Button className="max-w-full whitespace-normal" disabled={(points !== null && points.length < 3) || store.isPending || reading} onClick={() => store.mutate({ points: points ?? [], walls, aspect, position })}>{store.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{tr('Сохранить и построить 3D')}</Button>
      </div>
    </DialogContent>
  </Dialog>;
}
