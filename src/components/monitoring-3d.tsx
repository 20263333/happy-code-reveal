import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Focus, Maximize2 } from 'lucide-react';
import { BufferGeometry, CanvasTexture, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Shape, type InstancedMesh } from 'three';
import { buildScene, edgePositions, pitQuads, plateEdges, preferredPit, type Block3D, type Box, type Label, type Pit, type Plate, type Wall } from '@/lib/monitoring-3d-model';
import { useT } from '@/lib/i18n';

function Boxes({ items, color, opacity = 1 }: { items: Box[]; color: string; opacity?: number }) {
  const ref = useRef<InstancedMesh>(null);
  const invalidate = useThree(state => state.invalidate);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new Matrix4();
    items.forEach(([x, y, z, w, h, d], i) => mesh.setMatrixAt(i, matrix.makeScale(w, h, d).setPosition(x, y, z)));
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

/** Outer wall pieces: thin boxes turned along their own line on the plan. */
function Walls({ items, color }: { items: Wall[]; color: string }) {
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
    invalidate();
  }, [items, invalidate]);
  if (!items.length) return null;
  return (
    <instancedMesh key={items.length} ref={ref} args={[undefined, undefined, items.length]} frustumCulled={false}>
      <boxGeometry />
      <meshStandardMaterial color={color} roughness={0.95} />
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

/** Four smooth sloping faces, like the broad excavations in the reference monitoring view. */
function PitWalls({ pit }: { pit: Pit }) {
  const geometry = useMemo(() => {
    const next = new BufferGeometry();
    const positions = pitQuads(pit).flatMap(quad => [0, 1, 2, 0, 2, 3].flatMap(index => quad[index] ?? []));
    next.setAttribute('position', new Float32BufferAttribute(positions, 3));
    next.computeVertexNormals();
    return next;
  }, [pit]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} frustumCulled={false} receiveShadow>
    <meshStandardMaterial color="#aab69f" side={DoubleSide} roughness={1} />
  </mesh>;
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
  const textures = useMemo(() => {
    const map = new Map<string, { texture: CanvasTexture; aspect: number }>();
    for (const { text } of labels) {
      if (map.has(text)) continue;
      const canvas = document.createElement('canvas');
      const probe = canvas.getContext('2d');
      if (!probe) continue;
      const font = '700 56px system-ui, sans-serif';
      probe.font = font;
      canvas.width = Math.ceil(probe.measureText(text).width) + 24;
      canvas.height = 76;
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;
      ctx.font = font;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 8;
      ctx.strokeStyle = 'rgba(255,252,245,0.9)';
      ctx.strokeText(text, canvas.width / 2, 40);
      ctx.fillStyle = '#3d3a34';
      ctx.fillText(text, canvas.width / 2, 40);
      map.set(text, { texture: new CanvasTexture(canvas), aspect: canvas.width / canvas.height });
    }
    return map;
  }, [labels]);
  useEffect(() => () => textures.forEach(item => item.texture.dispose()), [textures]);
  return <>{labels.map((label, i) => {
    const item = textures.get(label.text);
    return item ? <sprite key={i} position={[label.x, label.y, label.z]} scale={[label.size * item.aspect, label.size, 1]} renderOrder={5}>
      <spriteMaterial map={item.texture} transparent depthTest={false} />
    </sprite> : null;
  })}</>;
}

type Controls = ComponentRef<typeof OrbitControls>;

/** Fits the whole site, or moves the orbit target into the excavation so both wheel and pinch zoom inspect the pit. */
function Fit({ distance, height, pit, controls }: { distance: number; height: number; pit: Pit | null; controls: RefObject<Controls | null> }) {
  const camera = useThree(state => state.camera);
  const aspect = useThree(state => state.size.width / Math.max(1, state.size.height));
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    if (pit) {
      const reach = Math.max(pit.topW, pit.topD) * 0.82 + 3;
      const targetY = -pit.depth * 0.48;
      camera.position.set(pit.x + reach * 0.72, targetY + reach * 0.72, pit.z + reach);
      controls.current?.target.set(pit.x, targetY, pit.z);
    } else {
      const reach = distance * Math.max(1.45, 1.35 / aspect);
      camera.position.set(reach * 0.8, reach * 0.72, reach);
      controls.current?.target.set(0, height / 3, 0);
    }
    controls.current?.update();
    invalidate();
  }, [camera, distance, height, pit, aspect, controls, invalidate]);
  return null;
}

/** Frame model of every block down to its pit: grey is built, translucent is still ahead, orange is in work, brick is laid walls. */
export default function Monitoring3D({ blocks, spinning = false }: { blocks: Block3D[]; spinning?: boolean }) {
  const { tr } = useT();
  const [pitFocused, setPitFocused] = useState(false);
  const controls = useRef<Controls>(null);
  const signature = JSON.stringify(blocks);
  const scene = useMemo(() => buildScene(JSON.parse(signature) as Block3D[]), [signature]);
  const focusedPit = pitFocused ? preferredPit(scene) : null;
  const distance = Math.max(scene.spanX, scene.spanZ, scene.height) * 0.8 + 18;
  const solidEdges = useMemo(() => plateEdges(scene, 'solid'), [scene]);
  const turf = useMemo(() => scene.earth.map(([x, , z, w, , d]): Box => [x, 0.03, z, w, 0.06, d]), [scene]);
  const ghostEdges = useMemo(() => plateEdges(scene, 'ghost'), [scene]);
  return <div className="relative h-full w-full">
    <Canvas key={blocks.map(block => block.id).join()} frameloop={spinning ? 'always' : 'demand'} camera={{ position: [distance * 0.8, distance * 0.72, distance], fov: 30, near: 0.05, far: 6000 }} dpr={[1, 1.75]}>
      <Fit distance={distance} height={scene.height} pit={focusedPit} controls={controls} />
      <ambientLight intensity={1.5} />
      <directionalLight position={[40, 80, 30]} intensity={1.7} />
      <directionalLight position={[-40, 30, -50]} intensity={0.5} />
      {scene.base ? <Boxes items={[scene.base]} color="#b5beaa" /> : null}
      <Boxes items={scene.earth} color="#c7cebb" />
      <Boxes items={turf} color="#d9dfd1" />
      {scene.pits.map(pit => <PitWalls key={`${pit.x}:${pit.z}`} pit={pit} />)}
      <Boxes items={scene.pitBottoms} color="#d4d8cc" />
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
      <Walls items={scene.walls} color="#c9896a" />
      <Walls items={scene.wallWork} color="#e39a2d" />
      <Labels labels={scene.labels} />
      <OrbitControls ref={controls} makeDefault enablePan zoomToCursor enableDamping autoRotate={spinning} autoRotateSpeed={0.9} minDistance={0.15} maxDistance={distance * 12} maxPolarAngle={Math.PI / 1.95} zoomSpeed={1.15} />
    </Canvas>
    {scene.pits.length ? <button type="button" data-testid="pit-zoom" aria-pressed={pitFocused} onClick={() => setPitFocused(value => !value)} className="absolute bottom-3 left-3 z-10 flex h-9 items-center gap-2 rounded-full border border-border bg-background/90 px-3 text-xs font-medium text-foreground shadow-sm transition-opacity hover:opacity-80">
      {pitFocused ? <Maximize2 className="h-4 w-4" /> : <Focus className="h-4 w-4" />}{tr(pitFocused ? 'Общий вид' : 'Котлован')}
    </button> : null}
  </div>;
}
