import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, Matrix4, type InstancedMesh } from 'three';
import { buildScene, edgePositions, type Block3D, type Box, type Label } from '@/lib/monitoring-3d-model';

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

function Outline({ items, color, opacity }: { items: Box[]; color: string; opacity: number }) {
  const geometry = useMemo(() => {
    const next = new BufferGeometry();
    next.setAttribute('position', new Float32BufferAttribute(edgePositions(items), 3));
    return next;
  }, [items]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!items.length) return null;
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

/** Frame model of every block: grey is built, translucent is still ahead, orange is the floor in work. */
export default function Monitoring3D({ blocks, spinning = false }: { blocks: Block3D[]; spinning?: boolean }) {
  const signature = JSON.stringify(blocks);
  const scene = useMemo(() => buildScene(JSON.parse(signature) as Block3D[]), [signature]);
  const distance = Math.max(scene.spanX, scene.spanZ, scene.height) * 0.8 + 18;
  return (
    <Canvas key={blocks.map(block => block.id).join()} frameloop={spinning ? 'always' : 'demand'} camera={{ position: [distance * 0.8, distance * 0.72, distance], fov: 30, near: 1, far: 2000 }} dpr={[1, 1.75]}>
      <Fit distance={distance} />
      <ambientLight intensity={1.5} />
      <directionalLight position={[40, 80, 30]} intensity={1.7} />
      <directionalLight position={[-40, 30, -50]} intensity={0.5} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.02}>
        <planeGeometry args={[scene.spanX + 6, scene.spanZ + 6]} />
        <meshStandardMaterial color="#a8bda4" roughness={1} />
      </mesh>
      <Boxes items={scene.pads} color="#b9cbb4" />
      <Outline items={scene.pads} color="#8fa58b" opacity={0.8} />
      <Boxes items={scene.solidSlabs} color="#d3d8de" />
      <Boxes items={scene.solidFrame} color="#9ca4ae" />
      <Outline items={scene.solidSlabs} color="#7b838d" opacity={0.55} />
      <Boxes items={scene.formwork} color="#e39a2d" />
      <Boxes items={scene.ghostFrame} color="#cdb893" opacity={0.16} />
      <Boxes items={scene.ghostSlabs} color="#efe0c4" opacity={0.26} />
      <Outline items={scene.ghostSlabs} color="#b3a384" opacity={0.5} />
      <Labels labels={scene.labels} />
      <OrbitControls makeDefault enablePan={false} enableDamping autoRotate={spinning} autoRotateSpeed={0.9} minDistance={18} maxDistance={distance * 4} maxPolarAngle={Math.PI / 2.08} target={[0, scene.height / 3, 0]} />
    </Canvas>
  );
}
