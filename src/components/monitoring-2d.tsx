import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, Focus, Hammer, Maximize2 } from 'lucide-react';
import { buildScene, markRequest, preferredPit, type Block3D } from '@/lib/monitoring-3d-model';
import type { MarkRequest } from '@/lib/wall-marks';
import { flatScene, type FlatFace } from '@/lib/monitoring-flat-model';
import { useT } from '@/lib/i18n';
import { flatFit, sceneEnvelope } from '@/lib/monitoring-view-fit';

type Point = [number, number, number];

/** The block model painted on a plain 2D canvas, for browsers whose graphics acceleration is off. Drag turns it, the wheel zooms. */
export default function Monitoring2D({ blocks, spinning: spin = false, onMark }: { blocks: Block3D[]; spinning?: boolean; onMark?: ((request: MarkRequest) => void) | undefined }) {
  const { tr } = useT();
  const [marking, setMarking] = useState(false);
  const spinning = spin && !marking;
  /** What was painted last, so a click can be matched to a wall. */
  const painted = useRef<{ faces: FlatFace[]; ox: number; oy: number; scale: number } | null>(null);
  const pick = useRef<((id: string) => void) | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  /** 0 is the whole site, 1 the pit from above, 2 the pit from underneath. */
  const [pitView, setPitView] = useState(0);
  /** focus is the point the picture turns around; rest is where it returns when zoomed all the way out. */
  const view = useRef({ yaw: 0.675, pitch: 0.52, zoom: 1, px: 0, py: 0, focus: [0, 0, 0] as Point, rest: [0, 0, 0] as Point });
  const signature = JSON.stringify(blocks);
  const scene = useMemo(() => buildScene(JSON.parse(signature) as Block3D[]), [signature]);
  const latest = useRef(scene);
  latest.current = scene;
  // Marking a wall rebuilds the scene but not its size, and must leave the chosen zoom and angle alone.
  const shape = `${blocks.map(block => block.id).join()}|${scene.spanX}|${scene.spanZ}|${scene.height}`;
  pick.current = marking && onMark ? id => { const request = markRequest(scene, blocks, id); if (request) onMark(request); } : null;
  useEffect(() => {
    const pit = pitView ? preferredPit(latest.current) : null;
    const rest: Point = pit ? [pit.x, -pit.depth * 0.48, pit.z] : [0, sceneEnvelope(latest.current).centreY, 0];
    view.current.rest = rest;
    view.current.focus = rest;
    view.current.pitch = pit && pitView === 2 ? -0.6 : 0.52;
    view.current.zoom = pit ? 2 : 1;
    view.current.px = 0;
    view.current.py = 0;
  }, [shape, pitView]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    let frame = 0;
    const paint = () => {
      frame = 0;
      const { yaw, pitch, zoom, px, py, focus } = view.current;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = canvas.clientWidth, height = canvas.clientHeight;
      if (!width || !height) return;
      if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) { canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      // The fit does not depend on the turn, so the picture does not pulse while it rotates.
      const fit = flatFit(scene, width, height, pitch);
      const scale = fit.scale * zoom;
      const [fx, fy, fz] = focus;
      const ox = width / 2 + px - (fx * Math.cos(yaw) - fz * Math.sin(yaw)) * scale;
      const oy = height / 2 + py - ((fx * Math.sin(yaw) + fz * Math.cos(yaw)) * Math.sin(pitch) - fy * Math.cos(pitch)) * scale;
      const flat = flatScene(scene, yaw, pitch, marking);
      painted.current = { faces: flat.faces, ox, oy, scale };
      ctx.lineJoin = 'round';
      ctx.lineWidth = 0.7;
      for (const face of flat.faces) {
        ctx.beginPath();
        face.points.forEach(([x, y], i) => (i ? ctx.lineTo(ox + x * scale, oy + y * scale) : ctx.moveTo(ox + x * scale, oy + y * scale)));
        ctx.closePath();
        ctx.globalAlpha = face.opacity;
        ctx.fillStyle = face.color;
        ctx.fill();
        if (face.line) { ctx.globalAlpha = Math.min(1, face.opacity + 0.3); ctx.strokeStyle = face.line; ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const label of flat.labels) {
        const caption = label.text === 'Подвал' ? tr(label.text) : label.text;
        const name = label.size > 2;
        const px = Math.max(name ? 12 : 8, label.size * scale * 0.75);
        ctx.font = `700 ${px}px system-ui, sans-serif`;
        ctx.lineWidth = px / 5;
        ctx.strokeStyle = 'rgba(255,252,245,0.9)';
        ctx.strokeText(caption, ox + label.x * scale, oy + label.y * scale);
        ctx.fillStyle = '#3d3a34';
        ctx.fillText(caption, ox + label.x * scale, oy + label.y * scale);
      }
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(paint); };
    paint();
    const observer = new ResizeObserver(request);
    observer.observe(canvas);

    let drag: { id: number; x: number; y: number } | null = null;
    let start = { x: 0, y: 0 };
    // Before a turn the pivot moves to whatever sits in the middle of the frame, so a zoomed-in detail turns in place.
    const anchor = () => {
      const last = painted.current;
      if (!last) return;
      const { yaw, pitch, px, py, focus: [fx, fy, fz] } = view.current;
      const ca = Math.cos(yaw), sa = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const u = fx * ca - fz * sa - px / last.scale;
      const v = (fx * sa + fz * ca) * sp - fy * cp - py / last.scale;
      const t = fx * sa * cp + fy * sp + fz * ca * cp;
      view.current.focus = [u * ca + v * sa * sp + t * sa * cp, -v * cp + t * sp, -u * sa + v * ca * sp + t * ca * cp];
      view.current.px = 0;
      view.current.py = 0;
    };
    const down = (event: PointerEvent) => { anchor(); drag = { id: event.pointerId, x: event.clientX, y: event.clientY }; start = { x: event.clientX, y: event.clientY }; canvas.setPointerCapture(event.pointerId); };
    const move = (event: PointerEvent) => {
      if (!drag || drag.id !== event.pointerId) return;
      view.current.yaw -= (event.clientX - drag.x) * 0.008;
      view.current.pitch = Math.max(-1.55, Math.min(1.55, view.current.pitch + (event.clientY - drag.y) * 0.006));
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      request();
    };
    const up = (event: PointerEvent) => {
      if (drag?.id !== event.pointerId) return;
      drag = null;
      const last = painted.current;
      // A press without a drag picks the nearest painted wall under the pointer.
      if (!pick.current || !last || event.type !== 'pointerup' || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return;
      const rect = canvas.getBoundingClientRect();
      const px = (event.clientX - rect.left - last.ox) / last.scale, py = (event.clientY - rect.top - last.oy) / last.scale;
      for (let i = last.faces.length - 1; i >= 0; i--) {
        const face = last.faces[i];
        if (!face?.wall) continue;
        let inside = false;
        face.points.forEach(([ax, ay], n) => {
          const [bx, by] = face.points[(n + face.points.length - 1) % face.points.length] ?? [ax, ay];
          if ((ay > py) !== (by > py) && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) inside = !inside;
        });
        if (inside) { pick.current(face.wall); return; }
      }
    };
    const wheel = (event: WheelEvent) => {
      event.preventDefault();
      const step = Math.max(-60, Math.min(60, event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY));
      const before = view.current.zoom;
      const next = Math.max(0.4, Math.min(60, before * Math.exp(-step * 0.002)));
      // The point under the cursor stays where it is, so any detail can be zoomed into.
      const rect = canvas.getBoundingClientRect();
      const cx = event.clientX - rect.left - rect.width / 2, cy = event.clientY - rect.top - rect.height / 2;
      view.current.px = next <= 1 ? 0 : cx - (cx - view.current.px) * (next / before);
      view.current.py = next <= 1 ? 0 : cy - (cy - view.current.py) * (next / before);
      view.current.zoom = next;
      if (next <= 1) view.current.focus = view.current.rest;
      request();
    };
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', wheel, { passive: false });
    let spin = 0;
    if (spinning) {
      let before = performance.now();
      const turn = (now: number) => { if (!drag) view.current.yaw += (now - before) * 0.00018; before = now; paint(); spin = requestAnimationFrame(turn); };
      spin = requestAnimationFrame(turn);
    }
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      cancelAnimationFrame(spin);
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerup', up);
      canvas.removeEventListener('pointercancel', up);
      canvas.removeEventListener('wheel', wheel);
    };
  }, [scene, spinning, pitView, tr, marking]);

  return <div className="relative h-full w-full">
    <canvas ref={ref} data-testid="monitoring-2d" className="block h-full w-full cursor-grab active:cursor-grabbing" />
    {scene.wallsTotal ? <p data-testid="walls-count" className="pointer-events-none absolute left-3 top-3 z-10 rounded-full border border-border bg-background/90 px-3 py-1 text-xs font-medium tabular-nums text-foreground shadow-sm">{tr('Стены')}: {scene.wallsDone} / {scene.wallsTotal}</p> : null}
    {onMark ? <button type="button" data-testid="mark-walls" aria-pressed={marking} onClick={() => setMarking(value => !value)} className={`absolute left-3 top-12 z-10 flex h-9 items-center gap-2 rounded-full border px-3 text-xs font-medium shadow-sm transition-opacity hover:opacity-80 ${marking ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-background/90 text-foreground'}`}>
      <Hammer className="h-4 w-4" />{tr(marking ? 'Готово' : 'Отметить стены')}
    </button> : null}
    {marking ? <p className="pointer-events-none absolute left-1/2 top-3 z-10 w-max max-w-[55%] -translate-x-1/2 rounded-xl border border-border bg-background/90 px-3 py-1 text-center text-xs text-foreground shadow-sm">{tr('Нажмите на стену, чтобы отметить её построенной; ещё раз — снять отметку.')}</p> : null}
    {scene.pits.length ? <button type="button" data-testid="pit-zoom-2d" onClick={() => setPitView(value => (value + 1) % 3)} className="absolute bottom-4 left-3 z-10 flex h-9 items-center gap-2 rounded-full border border-border bg-background/90 px-3 text-xs font-medium text-foreground shadow-sm transition-opacity hover:opacity-80">
      {pitView === 0 ? <Focus className="h-4 w-4" /> : pitView === 1 ? <ArrowDownToLine className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}{tr(pitView === 0 ? 'Котлован' : pitView === 1 ? 'Котлован снизу' : 'Общий вид')}
    </button> : null}
  </div>;
}
