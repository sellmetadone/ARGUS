import { useMemo, useRef } from 'react';
import { Canvas, useFrame, extend, type ThreeElements } from '@react-three/fiber';
import { ContactShadows, OrbitControls, shaderMaterial } from '@react-three/drei';
import * as THREE from 'three';
import { useStore } from '../../store/useStore';
import { ENTITY_COLORS, type EntityType } from '../../types';

type Node3 = { id: string; label: string; type: string; x: number; y: number; z: number; color: string; selected: boolean };

const NodeGlowMaterial = shaderMaterial(
  { uColor: new THREE.Color('#64748b'), uSelected: 0, uTime: 0 },
  /* glsl */ `
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      vNormal = normalize(normalMatrix * normal);
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vView = normalize(-mv.xyz);
      gl_Position = projectionMatrix * mv;
    }
  `,
  /* glsl */ `
    uniform vec3 uColor;
    uniform float uSelected;
    uniform float uTime;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
      float fres = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 2.15);
      float pulse = 0.55 + 0.45 * sin(uTime * 2.6);
      vec3 rim = uColor * (0.35 + uSelected * 0.7 * pulse);
      vec3 col = mix(uColor * 0.72, uColor, 0.55) + rim * fres;
      gl_FragColor = vec4(col, 0.96);
    }
  `
);

extend({ NodeGlowMaterial });

declare module '@react-three/fiber' {
  interface ThreeElements {
    nodeGlowMaterial: ThreeElements['shaderMaterial'] & {
      uColor?: THREE.Color;
      uSelected?: number;
      uTime?: number;
    };
  }
}

function layoutNodes(
  items: { id: string; label: string; type: string; position?: { x: number; y: number; z?: number } }[],
  colors: Record<string, string> | undefined,
  selectedId: string | null,
  path: Set<string>
): Node3[] {
  const n = Math.max(items.length, 1);
  return items.map((e, i) => {
    const color = colors?.[e.type] || ENTITY_COLORS[e.type as EntityType] || '#64748b';
    const selected = e.id === selectedId || path.has(e.id);
    if (e.position && typeof e.position.z === 'number') {
      return { id: e.id, label: e.label, type: e.type, x: e.position.x * 0.15, y: -(e.position.y || 0) * 0.15, z: e.position.z, color, selected };
    }
    const phi = Math.acos(1 - (2 * (i + 0.5)) / n);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const r = 16 + (i % 4) * 1.4;
    return {
      id: e.id,
      label: e.label,
      type: e.type,
      x: r * Math.sin(phi) * Math.cos(theta),
      y: r * Math.cos(phi),
      z: r * Math.sin(phi) * Math.sin(theta),
      color,
      selected,
    };
  });
}

function GlowNode({ node, onSelect }: { node: Node3; onSelect: (id: string) => void }) {
  const mat = useRef<THREE.ShaderMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.uniforms.uTime.value = clock.elapsedTime;
  });
  return (
    <mesh
      position={[node.x, node.y, node.z]}
      scale={node.selected ? 1.28 : 1}
      castShadow
      onClick={(e) => {
        e.stopPropagation();
        onSelect(node.id);
      }}
    >
      <sphereGeometry args={[0.72, 28, 20]} />
      <nodeGlowMaterial
        ref={mat}
        uColor={new THREE.Color(node.color)}
        uSelected={node.selected ? 1 : 0}
        transparent
      />
    </mesh>
  );
}

function Edges({ nodes, relationships, accent, edge }: { nodes: Node3[]; relationships: { sourceId: string; targetId: string }[]; accent: string; edge: string }) {
  const geo = useMemo(() => {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const pos: number[] = [];
    const col: number[] = [];
    const a = new THREE.Color(accent || '#d4a054');
    const b = new THREE.Color(edge || '#64748b');
    const pathIds = new Set(nodes.filter((n) => n.selected).map((n) => n.id));
    for (const r of relationships) {
      const s = byId.get(r.sourceId);
      const t = byId.get(r.targetId);
      if (!s || !t) continue;
      const on = pathIds.has(s.id) && pathIds.has(t.id);
      const c = on ? a : b;
      pos.push(s.x, s.y, s.z, t.x, t.y, t.z);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return g;
  }, [nodes, relationships, accent, edge]);
  if (!relationships.length) return null;
  return (
    <lineSegments geometry={geo}>
      <lineBasicMaterial vertexColors transparent opacity={0.7} />
    </lineSegments>
  );
}

function Scene({ nodes, relationships, accent, edge, bg, onSelect }: { nodes: Node3[]; relationships: { sourceId: string; targetId: string }[]; accent: string; edge: string; bg: string; onSelect: (id: string | null) => void }) {
  return (
    <>
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 36, 120]} />
      <ambientLight intensity={0.35} />
      <directionalLight
        position={[18, 28, 14]}
        intensity={1.35}
        castShadow
        shadow-mapSize-width={1024}
        shadow-mapSize-height={1024}
        shadow-camera-near={1}
        shadow-camera-far={80}
        shadow-camera-left={-30}
        shadow-camera-right={30}
        shadow-camera-top={30}
        shadow-camera-bottom={-30}
      />
      <directionalLight position={[-12, -6, -10]} intensity={0.35} color={accent || '#d4a054'} />
      <Edges nodes={nodes} relationships={relationships} accent={accent} edge={edge} />
      {nodes.map((n) => (
        <GlowNode key={n.id} node={n} onSelect={onSelect} />
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -18, 0]} receiveShadow>
        <planeGeometry args={[80, 80]} />
        <shadowMaterial opacity={0.28} />
      </mesh>
      <ContactShadows position={[0, -17.6, 0]} opacity={0.45} scale={50} blur={2.4} far={28} />
      <OrbitControls enableDamping dampingFactor={0.08} minDistance={8} maxDistance={110} autoRotate autoRotateSpeed={0.4} />
    </>
  );
}

export default function Graph3D() {
  const activeCaseId = useStore((s) => s.activeCaseId);
  const allEntities = useStore((s) => s.entities);
  const allRelationships = useStore((s) => s.relationships);
  const selectedEntityId = useStore((s) => s.selectedEntityId);
  const setSelectedEntity = useStore((s) => s.setSelectedEntity);
  const typeFilters = useStore((s) => s.typeFilters);
  const graphSearchQuery = useStore((s) => s.graphSearchQuery);
  const highlightedPath = useStore((s) => s.highlightedPath);
  const accentColor = useStore((s) => s.appearance.accentColor);
  const entityColors = useStore((s) => s.appearance.entityColors);
  const edgeColor = useStore((s) => s.appearance.edgeColor);
  const theme = useStore((s) => s.appearance.theme);

  const entities = useMemo(() => {
    let list = activeCaseId ? allEntities.filter((e) => e.caseId === activeCaseId) : [];
    if (typeFilters?.length) list = list.filter((e) => typeFilters.includes(e.type));
    if (graphSearchQuery?.trim()) {
      const q = graphSearchQuery.toLowerCase();
      list = list.filter((e) => (e.label || '').toLowerCase().includes(q) || (e.type || '').toLowerCase().includes(q));
    }
    return list;
  }, [allEntities, activeCaseId, typeFilters, graphSearchQuery]);

  const relationships = useMemo(
    () => (activeCaseId ? allRelationships.filter((r) => r.caseId === activeCaseId) : []),
    [allRelationships, activeCaseId]
  );

  const path = useMemo(() => new Set(highlightedPath || []), [highlightedPath]);
  const nodes = useMemo(
    () => layoutNodes(entities, entityColors, selectedEntityId, path),
    [entities, entityColors, selectedEntityId, path]
  );

  const bg = theme === 'light' ? '#f4f1ea' : theme === 'amoled' ? '#000000' : '#0b1016';

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', background: bg }}>
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: [0, 12, 40], fov: 50, near: 0.1, far: 400 }}
        gl={{ antialias: true }}
        onPointerMissed={() => setSelectedEntity(null)}
      >
        <color attach="background" args={[bg]} />
        <Scene
          nodes={nodes}
          relationships={relationships}
          accent={accentColor}
          edge={edgeColor}
          bg={bg}
          onSelect={(id) => setSelectedEntity(id)}
        />
      </Canvas>
      <div style={{ position: 'absolute', left: 10, bottom: 10, fontSize: 11, color: '#8a8478', pointerEvents: 'none' }}>
        R3F · shaders · shadows
      </div>
    </div>
  );
}
