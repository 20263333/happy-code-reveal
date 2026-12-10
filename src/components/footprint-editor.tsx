import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Hand, MapPinPlus, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { TransformComponent, TransformWrapper } from 'react-zoom-pan-pinch';
import { Button } from '@/components/ui/button';
import type { Footprint } from '@/lib/footprint';
import { insertFootprintPoint } from '@/lib/footprint-editor';
import { useT } from '@/lib/i18n';

export function FootprintEditor({ picture, aspect, points, onChange }: {
  picture: string | null; aspect: number; points: Footprint['points']; onChange: (points: Footprint['points']) => void;
}) {
  const { tr } = useT();
  const host = useRef<HTMLDivElement>(null);
  const board = useRef<SVGSVGElement>(null);
  const dragging = useRef<number | null>(null);
  const dragFinished = useRef(-Infinity);
  const pinching = useRef(false);
  const [size, setSize] = useState({ width: 1, height: 1 });
  const [marking, setMarking] = useState(false);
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
  const locate = (event: { clientX: number; clientY: number }): [number, number] | null => {
    const svg = board.current;
    const matrix = svg?.getScreenCTM();
    if (!svg || !matrix) return null;
    const cursor = svg.createSVGPoint();
    cursor.x = event.clientX; cursor.y = event.clientY;
    const position = cursor.matrixTransform(matrix.inverse());
    return [Math.max(0, Math.min(1, position.x / W)), Math.max(0, Math.min(1, position.y / 1000))];
  };
  const start = (event: PointerEvent, index: number) => {
    event.preventDefault(); event.stopPropagation();
    dragging.current = index;
    board.current?.setPointerCapture(event.pointerId);
  };
  const stop = (event: PointerEvent) => {
    if (dragging.current != null) dragFinished.current = performance.now();
    dragging.current = null;
    if (board.current?.hasPointerCapture(event.pointerId)) board.current.releasePointerCapture(event.pointerId);
  };
  return <div className="flex min-h-0 flex-1 flex-col gap-2">
    <TransformWrapper minScale={1} maxScale={8} centerOnInit centerZoomedOut
      wheel={{ step: 0.002 }} doubleClick={{ disabled: true }}
      panning={{ disabled: marking, excluded: ['footprint-handle'] }}
      onTransform={(_ref, state) => setScale(state.scale)}
      onPinchStart={() => { pinching.current = true; }} onPinchStop={() => { setTimeout(() => { pinching.current = false; }, 100); }}>
      {({ zoomIn, zoomOut, resetTransform }) => <>
        <div className="flex flex-wrap items-center gap-1 border-b border-border pb-2">
          <Button type="button" size="icon" variant="outline" aria-label={tr('Приблизить схему')} title={tr('Приблизить схему')} onClick={() => void zoomIn()}><ZoomIn className="h-4 w-4" /></Button>
          <Button type="button" size="icon" variant="outline" aria-label={tr('Отдалить схему')} title={tr('Отдалить схему')} onClick={() => void zoomOut()}><ZoomOut className="h-4 w-4" /></Button>
          <Button type="button" size="icon" variant="outline" aria-label={tr('Сбросить масштаб')} title={tr('Сбросить масштаб')} onClick={() => void resetTransform()}><RotateCcw className="h-4 w-4" /></Button>
          <output className="w-14 text-center text-xs tabular-nums" aria-label={tr('Масштаб')}>{Math.round(scale * 100)}%</output>
          <div className="ml-auto flex gap-1">
            <Button type="button" size="icon" variant={!marking ? 'default' : 'outline'} aria-pressed={!marking} aria-label={tr('Переместить схему')} title={tr('Переместить схему')} onClick={() => setMarking(false)}><Hand className="h-4 w-4" /></Button>
            <Button type="button" size="icon" variant={marking ? 'default' : 'outline'} aria-pressed={marking} disabled={points.length >= 60} aria-label={tr('Добавить точку')} title={tr('Добавить точку')} onClick={() => setMarking(true)}><MapPinPlus className="h-4 w-4" /></Button>
          </div>
        </div>
        <div ref={host} data-testid="footprint-viewport" className="relative min-h-0 flex-1 overflow-hidden rounded-lg border border-border bg-muted/40">
          <TransformComponent wrapperStyle={{ width: '100%', height: '100%' }} contentStyle={{ width, height }}>
            <svg ref={board} data-testid="footprint-board" viewBox={`0 0 ${W} 1000`} preserveAspectRatio="none" className={`h-full w-full touch-none select-none ${marking ? 'cursor-crosshair' : 'cursor-grab'}`}
              onClick={event => {
                if (!marking || pinching.current || performance.now() - dragFinished.current < 250 || event.target !== event.currentTarget) return;
                const point = locate(event);
                if (point) onChange(insertFootprintPoint(points, point, aspect));
              }}
              onPointerMove={event => {
                const index = dragging.current;
                if (index == null) return;
                const point = locate(event);
                if (point) onChange(points.map((old, i) => i === index ? point : old));
              }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={() => { dragging.current = null; }}>
              {picture ? <image href={picture} width={W} height={1000} preserveAspectRatio="none" className="pointer-events-none" /> : null}
              <polygon points={points.map(([x, y]) => `${x * W},${y * 1000}`).join(' ')} className="pointer-events-none fill-primary/20 stroke-primary" strokeWidth={radius / 3} strokeLinejoin="round" />
              {points.map(([x, y], i) => {
                const next = points[(i + 1) % points.length] ?? [x, y];
                const point: [number, number] = [(x + next[0]) / 2, (y + next[1]) / 2];
                return <circle key={`m${i}`} cx={point[0] * W} cy={point[1] * 1000} r={radius * 0.7} className="footprint-handle cursor-copy fill-background stroke-primary" strokeWidth={radius / 5}
                  onPointerDown={event => {
                    if (points.length >= 60) return;
                    start(event, i + 1);
                    onChange([...points.slice(0, i + 1), point, ...points.slice(i + 1)]);
                  }} />;
              })}
              {points.map(([x, y], i) => <circle key={`p${i}`} data-testid="footprint-corner" cx={x * W} cy={y * 1000} r={radius} className="footprint-handle cursor-grab fill-primary stroke-background" strokeWidth={radius / 4}
                onPointerDown={event => start(event, i)} onDoubleClick={event => { event.stopPropagation(); if (points.length > 3) onChange(points.filter((_, index) => index !== i)); }} />)}
            </svg>
          </TransformComponent>
        </div>
      </>}
    </TransformWrapper>
  </div>;
}