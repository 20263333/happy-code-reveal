import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Canvas, useThree, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { ArrowDownToLine, Focus, Maximize2 } from 'lucide-react';
import { MarkControls, type Marking } from './3d/mark-controls';
import { BufferGeometry, CanvasTexture, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Shape, Vector3, type Camera, type InstancedMesh } from 'three';
import type { MarkRequest } from '@/lib/wall-marks';
import { buildScene, edgePositions, markRequest, plateEdges, preferredPit, WALL_COLORS, type Block3D, type Box, type FramePart, type Label, type Pit, type Plate, type Wall } from '@/lib/monitoring-3d-model';
import { useT } from '@/lib/i18n';
import { perspectiveFit } from '@/lib/monitoring-view-fit';
import type { Scene3D } from '@/lib/monitoring-3d-model';

function Boxes({ items, color, opacity = 1 }: { items: Box[]; color: string; opacity?: number }) {
  const ref = useRef<InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new Matrix4(), size = new Matrix4();
    items.forEach(([x, y, z, w, h, d, angle = 0], i) => mesh.setMatrixAt(i, matrix.makeRotationY(angle).multiply(size.makeScale(w, h, d)).setPosition(x, y, z)));
    mesh.instanceMatrix.needsUpdate = true;
    invalidate();
  }, [items, invalidate]);
  if (!items.length) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false}>
      <boxGeometry />
      <meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} roughness={0.9} />
    </instancedMesh>
  );
}

/** Unseen covers over every poured piece of the frame: they only catch the click that marks the piece. */
function FramePicks({ parts, onPick }: { parts: FramePart[]; onPick: (id: string) => void }) {
  const ref = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new Matrix4(), size = new Matrix4();
    // A little larger than the piece, so a thin column is easy to hit.
    parts.forEach(({ box: [x, y, z, w, h, d, angle = 0] }, i) => mesh.setMatrixAt(i, matrix.makeRotationY(angle).multiply(size.makeScale(w + 0.3, h, d + 0.3)).setPosition(x, y, z)));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [parts]);
  if (!parts.length) return null;
  const click = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 5) return;
    event.stopPropagation();
    const id = parts[event.instanceId ?? -1]?.id;
    if (id) onPick(id);
  };
  return (
    <instancedMesh key={parts.length} ref={ref} args={[undefined, undefined, parts.length]} frustumCulled={false} onClick={click}>
      <boxGeometry />
      <meshBasicMaterial transparent opacity={0} depthWrite={false} />
    </instancedMesh>
  );
}

/** Outer wall pieces: thin boxes turned along their own line on the plan. */
function Walls({ items, color, opacity = 1, onPick }: { items: Wall[]; color: string; opacity?: number; onPick?: ((id: string) => void) | undefined }) {
  const ref = useRef<InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const turn = new Matrix4(), size = new Matrix4();
    items.forEach(({ ax, az, bx, bz, y, h }, i) => {
      turn.makeRotationY(Math.atan2(az - bz, bx - ax)).multiply(size.makeScale(Math.hypot(bx - ax, bz - az), h, 0.22)).setPosition((ax + bx) / 2, y + h / 2, (az + bz) / 2);
      mesh.setMatrixAt(i, turn);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    invalidate();
  }, [items, invalidate]);
  if (!items.length) return null;
  // A click that ends a turn of the picture is not a pick.
  const click = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 5) return;
    event.stopPropagation();
    const id = items[event.instanceId ?? -1]?.id;
    if (id) onPick?.(id);
  };
  return (
    <instancedMesh key={items.length} ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false} {...(onPick ? { onClick: click } : {})}>
      <boxGeometry />
      <meshStandardMaterial color={color} roughness={0.95} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} />
    </instancedMesh>
  );
}

/** Floor plates cut to the outlines recognised from uploaded plans: one geometry per outline, reused by every floor. */
function Plates({ shapes, plates, kind, color, opacity = 1 }: { shapes: [number, number][][]; plates: Plate[]; kind: Plate['kind']; color: string; opacity?: number }) {
  const geometries = useMemo(() => shapes.map(points => {
    // The shape is drawn flat and laid down, so its second axis becomes depth towards the viewer.
    const geometry = new ExtrudeGeometry(new Shape().setFromPoints(points.map(([x, z]) => ({ x, y: -z })) as never), { depth: 1, bevelEnabled: false });
    geometry.rotateX(-Math.PI / 2);
    return geometry;
  }), [shapes]);
  useEffect(() => () => geometries.forEach(geometry => geometry.dispose()), [geometries]);
  return <>{plates.map((plate, i) => {
    const geometry = geometries[plate.shape];
    return plate.kind === kind && geometry ? <mesh key={i} geometry={geometry} position={[plate.x, plate.y, plate.z]} scale={[1, plate.h, 1]} frustumCulled={false}>
      <meshStandardMaterial color={color} transparent={opacity < 1} opacity={opacity} depthWrite={opacity === 1} roughness={0.9} />
    </mesh> : null;
  })}</>;
}

function Outline({ items, extra, color, opacity }: { items: Box[]; extra?: number[]; color: string; opacity: number }) {
  const geometry = useMemo(() => {
    const next = new BufferGeometry();
    next.setAttribute('position', new Float32BufferAttribute([...edgePositions(items), ...(extra ?? [])], 3));
    return next;
  }, [items, extra]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!items.length && !extra?.length) return null;
  return <lineSegments geometry={geometry} frustumCulled={false}><lineBasicMaterial color={color} transparent opacity={opacity} /></lineSegments>;
}

function Labels({ labels }: { labels: Label[] }) {
  const { tr } = useT();
  const textures = useMemo(() => {
    const map = new Map<string, { texture: CanvasTexture; aspect: number }>();
    for (const { text } of labels) {
      if (map.has(text)) continue;
      const canvas = document.createElement('canvas');
      const probe = canvas.getContext('2d');
      if (!probe) continue;
      const font = '700 56px system-ui, sans-serif';
      const caption = text === 'Подвал' ? tr(text) : text;
      probe.font = font;
      canvas.width = Math.ceil(probe.measureText(caption).width) + 24;
      canvas.height = 76;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255,252,245,0.9)';
      ctx.strokeText(caption, canvas.width / 2, 40);
      ctx.fillStyle = '#3d3a34';
      ctx.fillText(caption, canvas.width / 2, 40);
      map.set(text, { texture: new CanvasTexture(canvas), aspect: canvas.width / canvas.height });
    }
    return map;
  }, [labels, tr]);
  useEffect(() => () => textures.forEach(item => item.texture.dispose()), [textures]);
  return <>{labels.map((label, i) => {
    const item = textures.get(label.text);
    return item ? <sprite key={i} position={[label.x, label.y, label.z]} scale={[label.size * item.aspect, label.size, 1]} renderOrder={5}>
      <spriteMaterial map={item.texture} transparent depthTest={false} />
    </sprite> : null;
  })}</>;
}

type Controls = ComponentRef<typeof OrbitControls>;

type Rig = { camera: Camera; invalidate: () => void };
/** Shortest orbit radius the wheel leaves: below it the wheel keeps flying forward instead of slowing to a stop. */
const NEAR = 5;

/** Hands the camera to the wheel handler that lives outside the canvas. */
function RigLink({ rig }: { rig: RefObject<Rig | null> }) {
  const camera = useThree(state => state.camera);
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => { rig.current = { camera, invalidate }; return () => { rig.current = null; }; }, [camera, invalidate, rig]);
  return null;
}

/** Fits the whole site, or looks into the excavation from above or from underneath. */
function Fit({ scene, shape, pitView, moved, controls }: { scene: Scene3D; shape: string; pitView: number; moved: RefObject<boolean>; controls: RefObject<Controls | null> }) {
  const camera = useThree(state => state.camera);
  const aspect = useThree(state => state.size.width / Math.max(1, state.size.height));
  const invalidate = useThree(state => state.invalidate);
  const latest = useRef(scene);
  latest.current = scene;
  const fitted = useRef('');
  useEffect(() => {
    // Marking a wall rebuilds the scene but not its size: the zoom and angle the viewer chose stay as they are.
    const key = `${shape}|${pitView}`;
    if (key === fitted.current && moved.current) return;
    fitted.current = key;
    moved.current = false;
    const scene = latest.current;
    const pit: Pit | null = pitView ? preferredPit(scene) : null;
    const below = pitView === 2;
    if (pit) {
      const reach = Math.max(pit.topW, pit.topD) * Math.max(1.45, 1.3 / aspect) + 4;
      const targetY = below ? -pit.depth : -pit.depth / 2;
      camera.position.set(pit.x + reach * 0.55, targetY + reach * (below ? -0.75 : 0.8), pit.z + reach * 0.8);
      controls.current?.target.set(pit.x, targetY, pit.z);
    } else {
      const fit = perspectiveFit(scene, aspect, 30);
      const direction = new Vector3(0.8, 0.72, 1).normalize();
      camera.position.copy(direction.multiplyScalar(fit.distance)).add(new Vector3(0, fit.centreY, 0));
      controls.current?.target.set(0, fit.centreY, 0);
    }
    controls.current?.update();
    invalidate();
  }, [camera, shape, pitView, moved, aspect, controls, invalidate]);
  return null;
}

/** Frame model of every block down to its pit: grey is built, translucent is still ahead, orange is in work, brick is laid walls. */
export default function Monitoring3D({ blocks, spinning: spin = false, onMark }: { blocks: Block3D[]; spinning?: boolean; onMark?: ((request: MarkRequest) => void) | undefined }) {
  const { tr } = useT();
  const [marking, setMarking] = useState<Marking>(false);
  // The picture stands still while walls are being picked.
  const spinning = spin && !marking;
  /** 0 is the whole site, 1 the pit from above, 2 the pit from underneath. */
  const [pitView, setPitView] = useState(0);
  const controls = useRef<Controls>(null);
  const rig = useRef<Rig | null>(null);
  const frame = useRef<HTMLDivElement>(null);
  const signature = JSON.stringify(blocks);
  const scene = useMemo(() => buildScene(JSON.parse(signature) as Block3D[]), [signature]);
  const moved = useRef(false);
  const shape = `${blocks.map(block => block.id).join()}|${scene.spanX}|${scene.spanZ}|${scene.height}`;
  const choose = marking && onMark ? (id: string) => { const request = markRequest(scene, blocks, id); if (request) onMark(request); } : undefined;
  const pick = marking === 'walls' ? choose : undefined;
  const distance = Math.max(scene.spanX, scene.spanZ, scene.height) * 0.8 + 18;
  const solidEdges = useMemo(() => plateEdges(scene, 'solid'), [scene]);
  const ghostEdges = useMemo(() => plateEdges(scene, 'ghost'), [scene]);
  const farthest = distance * 12;
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    // The wheel moves the camera along the line under the cursor and never stalls: close up it keeps a steady step,
    // so one can fly down into the pit, through the ground and out underneath.
    const wheel = (event: WheelEvent) => {
      const orbit = controls.current, link = rig.current;
      if (!orbit || !link) return;
      event.preventDefault();
      event.stopPropagation();
      moved.current = true;
      const { camera } = link;
      const rect = element.getBoundingClientRect();
      const step = Math.max(-240, Math.min(240, event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY));
      const k = 1 - Math.exp(-Math.abs(step) * 0.0016);
      const ray = new Vector3(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1, 0.5).unproject(camera).sub(camera.position).normalize();
      const look = new Vector3().subVectors(orbit.target, camera.position);
      const radius = look.length();
      look.normalize();
      let next = radius;
      if (step < 0) {
        camera.position.addScaledVector(ray, Math.max(radius, NEAR) * k);
        next = Math.max(NEAR, radius * (1 - k));
      } else {
        next = Math.min(farthest, radius / (1 - k));
        camera.position.addScaledVector(ray, radius - next);
      }
      orbit.target.copy(camera.position).addScaledVector(look, next);
      orbit.update();
      link.invalidate();
    };
    element.addEventListener('wheel', wheel, { capture: true, passive: false });
    return () => element.removeEventListener('wheel', wheel, { capture: true });
  }, [farthest]);
  return <div ref={frame} className="relative h-full w-full">
    <Canvas key={blocks.map(block => block.id).join()} frameloop={spinning ? 'always' : 'demand'} camera={{ position: [distance * 0.8, distance * 0.72, distance], fov: 30, near: 0.05, far: 6000 }} dpr={[1, 1.75]}>
      <RigLink rig={rig} />
      <Fit scene={scene} shape={shape} pitView={pitView} moved={moved} controls={controls} />
      <ambientLight intensity={1.5} />
      <directionalLight position={[40, 80, 30]} intensity={1.7} />
      <directionalLight position={[-40, 30, -50]} intensity={0.5} />
      <Boxes items={scene.earth} color="#6f7463" />
      <Boxes items={scene.pitBottoms} color="#5d605a" />
      <Outline items={scene.plots} color="#7f8e7b" opacity={0.55} />
      <Boxes items={scene.pads} color="#d9dfd1" />
      <Outline items={scene.pads} color="#aab69f" opacity={0.8} />
      <Boxes items={scene.solidSlabs} color="#d3d8de" />
      <Boxes items={scene.solidFrame} color="#9ca4ae" />
      <Outline items={scene.solidSlabs} extra={solidEdges} color="#7b838d" opacity={0.55} />
      <Plates shapes={scene.shapes} plates={scene.plates} kind="solid" color="#d3d8de" />
      <Plates shapes={scene.shapes} plates={scene.plates} kind="work" color="#e39a2d" />
      <Plates shapes={scene.shapes} plates={scene.plates} kind="ghost" color="#efe0c4" opacity={0.26} />
      <Boxes items={scene.formwork} color="#e39a2d" />
      <Boxes items={scene.ghostFrame} color="#cdb893" opacity={0.16} />
      <Boxes items={scene.ghostSlabs} color="#efe0c4" opacity={0.26} />
      <Outline items={scene.ghostSlabs} extra={ghostEdges} color="#b3a384" opacity={0.5} />
      <Walls items={scene.walls} color={WALL_COLORS.built} onPick={pick} />
      <Walls items={scene.wallWork} color={WALL_COLORS.work} onPick={pick} />
      {marking === 'frame' && choose ? <FramePicks parts={scene.frameParts} onPick={choose} /> : null}
      {marking === 'walls' ? <Walls items={scene.wallAhead} color={WALL_COLORS.ahead} opacity={0.28} onPick={pick} /> : null}
      <Walls items={scene.basementWalls.filter(wall => wall.kind === 'solid')} color="#c3c8ce" />
      <Walls items={scene.basementWalls.filter(wall => wall.kind === 'ghost')} color="#cdb893" opacity={0.18} />
      <Labels labels={scene.labels} />
      <OrbitControls ref={controls} makeDefault onStart={() => { moved.current = true; }} enablePan enableDamping autoRotate={spinning} autoRotateSpeed={0.9} minDistance={1} maxDistance={farthest} />
    </Canvas>
    <MarkControls scene={scene} marking={marking} onChange={setMarking} canMark={!!onMark} />
    {scene.pits.length ? <button type="button" data-testid="pit-zoom" onClick={() => setPitView(value => (value + 1) % 3)} className="absolute bottom-3 left-3 z-10 flex h-9 items-center gap-2 rounded-full border border-border bg-background/90 px-3 text-xs font-medium text-foreground shadow-sm transition-opacity hover:opacity-80">
      {pitView === 0 ? <Focus className="h-4 w-4" /> : pitView === 1 ? <ArrowDownToLine className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}{tr(pitView === 0 ? 'Котлован' : pitView === 1 ? 'Котлован снизу' : 'Общий вид')}
    </button> : null}
  </div>;
}
