import { Canvas } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';

export type Block3D = { id: string; name: string; floors: number; progress: number | null };

const FLOOR = 0.62;
const WIDTH = 6;
const DEPTH = 3.6;
const GAP = 4;

/** Procedural view: every block is a stack of its real floors; the finished share of floors is drawn solid. */
export default function Monitoring3D({ blocks }: { blocks: Block3D[] }) {
  const cols = Math.max(1, Math.ceil(Math.sqrt(blocks.length)));
  const rows = Math.ceil(blocks.length / cols);
  const spanX = cols * (WIDTH + GAP);
  const spanZ = rows * (DEPTH + GAP);
  const tallest = Math.max(1, ...blocks.map(b => b.floors)) * FLOOR;
  const distance = Math.max(spanX, spanZ, tallest) * 1.25 + 10;
  return (
    <Canvas camera={{ position: [distance, distance * 0.75, distance], fov: 32 }} dpr={[1, 1.5]}>
      <ambientLight intensity={1.1} />
      <directionalLight position={[12, 24, 8]} intensity={1.4} />
      <mesh rotation-x={-Math.PI / 2} position-y={-0.03}>
        <planeGeometry args={[spanX + 4, spanZ + 4]} />
        <meshStandardMaterial color="#9cb39a" />
      </mesh>
      {blocks.map((block, i) => {
        const x = (i % cols) * (WIDTH + GAP) - spanX / 2 + (WIDTH + GAP) / 2;
        const z = Math.floor(i / cols) * (DEPTH + GAP) - spanZ / 2 + (DEPTH + GAP) / 2;
        const built = Math.round((block.floors * (block.progress ?? 0)) / 100);
        return (
          <group key={block.id} position={[x, 0, z]}>
            {Array.from({ length: block.floors }, (_, floor) => (
              <mesh key={floor} position-y={floor * FLOOR + FLOOR / 2}>
                <boxGeometry args={[WIDTH, FLOOR * 0.82, DEPTH]} />
                {floor < built
                  ? <meshStandardMaterial color="#d9dee3" />
                  : <meshStandardMaterial color="#c8a97a" transparent opacity={0.28} />}
              </mesh>
            ))}
            <Html position={[0, block.floors * FLOOR + 1, 0]} center zIndexRange={[10, 0]}>
              <span className="pointer-events-none whitespace-nowrap rounded-md bg-card/90 px-1.5 py-0.5 text-[11px] font-semibold text-foreground shadow-xs">
                {block.name}{block.progress == null ? '' : ` · ${block.progress}%`}
              </span>
            </Html>
          </group>
        );
      })}
      <OrbitControls enablePan={false} maxPolarAngle={Math.PI / 2.1} target={[0, tallest / 3, 0]} />
    </Canvas>
  );
}
