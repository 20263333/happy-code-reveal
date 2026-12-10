import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { BrickWall, Hand, MapPinPlus, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch';
import { Button } from '@/components/ui/button';
import { MAX_FOOTPRINT_WALLS, type Footprint, type PlanPoint, type PlanWall } from '@/lib/footprint';
import { insertFootprintPoint, insertFootprintWall } from '@/lib/footprint-editor';
import { useT } from '@/lib/i18n';

type Tool = 'pan' | 'outline' | 'wall';
type Drag = { kind: 'point'; index: number } | { kind: 'wall'; index: number; end: 'a' | 'b' };

export function FootprintEditor({ picture, aspect, points, walls, onChange, onWallsChange }: {
  picture: string | null; aspect: number; points: Footprint['points']; walls: PlanWall[];
  onChange: (points: Footprint['points']) => void; onWallsChange: (walls: PlanWall[]) => void;
}) {
  const { tr } = useT();
  const host = useRef<HTMLDivElement>(null);
  const board = useRef<SVGSVGElement>(null);
  const dragging = useRef<Drag | null>(null);
  const dragFinished = useRef(-Infinity);
  const pinching = useRef(false);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [tool, setTool] = useState<Tool>('pan');
  const [pending, setPending] = useState<PlanPoint | null>(null);
  const [scale, setScale] = useState(1);
  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const width = Math.min(size.width, size.height * aspect);
  const height = width / aspect;
  const W = aspect * 1000;
  const radius = 7 * 1000 / Math.max(height, 1) / scale;
  const locate = (event: { clientX: number; clientY: number }): PlanPoint | null => {
    const svg = board.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const cursor = svg.createSVGPoint();
    cursor.x = event.clientX; cursor.y = event.clientY;
    const position = cursor.matrixTransform(matrix.inverse());
    return [Math.max(0, Math.min(1, position.x / W)), Math.max(0, Math.min(1, position.y / 1000))];
  };
  const capture = (event: PointerEvent, drag: Drag) => {
    event.preventDefault(); event.stopPropagation();
    dragging.current = drag;
    board.current?.setPointerCapture(event.pointerId);
  };
  const stop = (event: PointerEvent) => {
    if (dragging.current != null) dragFinished.current = performance.now();
    dragging.current = null;
    if (board.current?.hasPointerCapture(event.pointerId)) board.current.releasePointerCapture(event.pointerId);
  };
  const chooseTool = (next: Tool) => { setTool(next); setPending(null); };
  return <div className="flex min-h-0 flex-1 flex-col gap-2">
    <TransformWrapper minScale={1} maxScale={8} centerOnInit centerZoomedOut
      wheel={{ step: 0.002 }} doubleClick={{ disabled: true }}
      panning={{ disabled: tool !== 'pan', excluded: ['footprint-handle'] }}
      onTransform={(_ref, state) => setScale(state.scale)}
      onPinchStart={() => { pinching.current = true; }} onPinchStop={() => { setTimeout(() => { pinching.current = false; }, 100); }}>
      {({ zoomIn, zoomOut, resetTransform }) => <>
        <div className="flex flex-wrap items-center gap-1 border-b border-border pb-2">
          <Button type="button" size="icon" variant="outline" aria-label={tr('Приблизить схему')} title={tr('Приблизить схему')} onClick={() => void zoomIn()}><ZoomIn className="h-4 w-4" /></Button>
          <Button type="button" size="icon" variant="outline" aria-label={tr('Отдалить схему')} title={tr('Отдалить схему')} onClick={() => void zoomOut()}><ZoomOut className="h-4 w-4" /></Button>
          <Button type="button" size="icon" variant="outline" aria-label={tr('Сбросить масштаб')} title={tr('Сбросить масштаб')} onClick={() => void resetTransform()}><RotateCcw className="h-4 w-4" /></Button>
          <output className="w-14 text-center text-xs tabular-nums" aria-label={tr('Масштаб')}>{Math.round(scale * 100)}%</output>
          <span className="text-xs text-muted-foreground">{tr('Стены')}: {walls.length}</span>
          <div className="ml-auto flex gap-1">
            <Button type="button" size="icon" variant={tool === 'pan' ? 'default' : 'outline'} aria-pressed={tool === 'pan'} aria-label={tr('Переместить схему')} title={tr('Переместить схему')} onClick={() => chooseTool('pan')}><Hand className="h-4 w-4" /></Button>
            <Button type="button" size="icon" variant={tool === 'outline' ? 'default' : 'outline'} aria-pressed={tool === 'outline'} disabled={points.length >= 60} aria-label={tr('Добавить точку')} title={tr('Добавить точку')} onClick={() => chooseTool('outline')}><MapPinPlus className="h-4 w-4" /></Button>
            <Button type="button" size="icon" variant={tool === 'wall' ? 'default' : 'outline'} aria-pressed={tool === 'wall'} disabled={walls.length >= MAX_FOOTPRINT_WALLS} aria-label={tr('Добавить стену')} title={tr('Добавить стену')} onClick={() => chooseTool('wall')}><BrickWall className="h-4 w-4" /></Button>
          </div>
        </div>
        <p className="shrink-0 text-xs text-muted-foreground">{tr(tool === 'wall'
          ? 'Для новой стены нажмите её начало и конец. Концы можно тянуть; двойной щелчок по линии удаляет стену.'
          : 'Тяните оранжевые точки на углы здания. Белая точка на стороне добавляет угол, двойной щелчок по углу убирает его.')}</p>
        <div ref={host} data-testid="footprint-viewport" className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-muted/40">
          <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }} contentStyle={{ width, height }}>
            <svg ref={board} data-testid="footprint-board" viewBox={`0 0 ${W} 1000`} preserveAspectRatio="none" className={`h-full w-full touch-none select-none ${tool === 'pan' ? 'cursor-grab' : 'cursor-crosshair'}`}
              onClick={event => {
                if (tool === 'pan' || pinching.current || performance.now() - dragFinished.current < 250 || event.target !== event.currentTarget) return;
                const point = locate(event);
                if (!point) return;
                if (tool === 'outline') onChange(insertFootprintPoint(points, point, aspect));
                else if (!pending) setPending(point);
                else { onWallsChange(insertFootprintWall(walls, pending, point, aspect)); setPending(null); }
              }}
              onPointerMove={event => {
                const drag = dragging.current;
                if (!drag) return;
                const point = locate(event);
                if (!point) return;
                if (drag.kind === 'point') onChange(points.map((old, i) => i === drag.index ? point : old));
                else onWallsChange(walls.map((old, i) => i === drag.index ? { ...old, [drag.end]: point } : old));
              }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={() => { dragging.current = null; }}>
              {picture ? <image href={picture} width={W} height={1000} preserveAspectRatio="none" className="pointer-events-none" /> : null}
              <polygon points={points.map(([x, y]) => `${x * W},${y * 1000}`).join(' ')} className="pointer-events-none fill-primary/20 stroke-primary" strokeWidth={radius / 3} strokeLinejoin="round" />
              {walls.map((wall, i) => <g key={`w${i}`}>
                <line x1={wall.a[0] * W} y1={wall.a[1] * 1000} x2={wall.b[0] * W} y2={wall.b[1] * 1000} className="pointer-events-none stroke-success" strokeWidth={radius / 2} strokeLinecap="round" />
                <line x1={wall.a[0] * W} y1={wall.a[1] * 1000} x2={wall.b[0] * W} y2={wall.b[1] * 1000} stroke="transparent" strokeWidth={radius * 2.5} strokeLinecap="round" className={tool === 'wall' ? 'cursor-pointer' : 'pointer-events-none'}
                  onDoubleClick={event => { if (tool !== 'wall') return; event.stopPropagation(); onWallsChange(walls.filter((_, index) => index !== i)); }} />
              </g>)}
              {tool === 'outline' ? points.map(([x, y], i) => {
                const next = points[(i + 1) % points.length] ?? [x, y];
                const point: PlanPoint = [(x + next[0]) / 2, (y + next[1]) / 2];
                return <circle key={`m${i}`} cx={point[0] * W} cy={point[1] * 1000} r={radius * 0.7} className="footprint-handle cursor-copy fill-background stroke-primary" strokeWidth={radius / 5}
                  onPointerDown={event => {
                    if (points.length >= 60) return;
                    capture(event, { kind: 'point', index: i + 1 });
                    onChange([...points.slice(0, i + 1), point, ...points.slice(i + 1)]);
                  }} />;
              }) : null}
              {tool === 'outline' ? points.map(([x, y], i) => <circle key={`p${i}`} data-testid="footprint-corner" cx={x * W} cy={y * 1000} r={radius} className="footprint-handle cursor-grab fill-primary stroke-background" strokeWidth={radius / 4}
                onPointerDown={event => capture(event, { kind: 'point', index: i })} onDoubleClick={event => { event.stopPropagation(); if (points.length > 3) onChange(points.filter((_, index) => index !== i)); }} />) : null}
              {tool === 'wall' ? walls.flatMap((wall, i) => (['a', 'b'] as const).map(end => {
                const point = wall[end];
                return <circle key={`${i}-${end}`} data-testid="footprint-wall-end" cx={point[0] * W} cy={point[1] * 1000} r={radius} className="footprint-handle cursor-grab fill-success stroke-background" strokeWidth={radius / 4}
                  onPointerDown={event => capture(event, { kind: 'wall', index: i, end })} />;
              })) : null}
              {pending ? <circle cx={pending[0] * W} cy={pending[1] * 1000} r={radius} className="pointer-events-none fill-warning stroke-background" strokeWidth={radius / 4} /> : null}
            </svg>
          </TransformComponent>
        </div>
      </>}
    </TransformWrapper>
  </div>;
}
