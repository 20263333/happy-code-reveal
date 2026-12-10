import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { BufferGeometry, CanvasTexture, ExtrudeGeometry, Float32BufferAttribute, Matrix4, Shape, type InstancedMesh } from 'three';
import { buildScene, edgePositions, plateEdges, type Block3D, type Box, type Label, type Plate, type Wall } from '@/lib/monitoring-3d-model';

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

/** Pulls the camera back on narrow canvases so every block stays in view. */
function Fit({ distance }: { distance: number }) {
  const camera = useThree(state => state.camera);
  const aspect = useThree(state => state.size.width / Math.max(1, state.size.height));
  const invalidate = useThree(state => state.invalidate);
  useEffect(() => {
    const reach = distance * Math.max(1.45, 1.35 / aspect);
    camera.position.set(reach * 0.8, reach * 0.72, reach);
    invalidate();
  }, [camera, distance, aspect, invalidate]);
  return null;
}

/** Frame model of every block down to its pit: grey is built, translucent is still ahead, orange is in work, brick is laid walls. */
export default function Monitoring3D({ blocks, spinning = false }: { blocks: Block3D[]; spinning?: boolean }) {
  const signature = JSON.stringify(blocks);
  const scene = useMemo(() => buildScene(JSON.parse(signature) as Block3D[]), [signature]);
  const distance = Math.max(scene.spanX, scene.spanZ, scene.height) * 0.8 + 18;
  const solidEdges = useMemo(() => plateEdges(scene, 'solid'), [scene]);
  const turf = useMemo(() => scene.earth.map(([x, , z, w, , d]): Box => [x, 0.03, z, w, 0.06, d]), [scene]);
  const ghostEdges = useMemo(() => plateEdges(scene, 'ghost'), [scene]);
  return (
    <Canvas key={blocks.map(block => block.id).join()} frameloop={spinning ? 'always' : 'demand'} camera={{ position: [distance * 0.8, distance * 0.72, distance], fov: 30, near: 0.3, far: 6000 }} dpr={[1, 1.75]}>
      <Fit distance={distance} />
      <ambientLight intensity={1.5} />
      <directionalLight position={[40, 80, 30]} intensity={1.7} />
      <directionalLight position={[-40, 30, -50]} intensity={0.5} />
      {scene.base ? <Boxes items={[scene.base]} color="#86725a" /> : null}
      <Boxes items={scene.earth} color="#a08a6c" />
      <Boxes items={turf} color="#a8bda4" />
      <Boxes items={scene.pads} color="#b9cbb4" />
      <Outline items={scene.pads} color="#8fa58b" opacity={0.8} />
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
      <OrbitControls makeDefault enablePan zoomToCursor enableDamping autoRotate={spinning} autoRotateSpeed={0.9} minDistance={1.5} maxDistance={distance * 12} maxPolarAngle={Math.PI / 2.08} target={[0, scene.height / 3, 0]} />
    </Canvas>
  );
}
