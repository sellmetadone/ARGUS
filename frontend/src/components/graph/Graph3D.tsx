import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '../../store/useStore';
import { ENTITY_COLORS, type EntityType } from '../../types';

type Node3 = {
  id: string;
  label: string;
  type: string;
  x: number;
  y: number;
  z: number;
};

function layoutNodes(
  items: { id: string; label: string; type: string; position?: { x: number; y: number; z?: number } }[]
): Node3[] {
  const n = Math.max(items.length, 1);
  return items.map((e, i) => {
    if (e.position && typeof e.position.z === 'number') {
      return {
        id: e.id,
        label: e.label,
        type: e.type,
        x: e.position.x * 0.15,
        y: -(e.position.y || 0) * 0.15,
        z: e.position.z,
      };
    }
    const phi = Math.acos(1 - (2 * (i + 0.5)) / n);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const r = 18 + (i % 4) * 1.6;
    return {
      id: e.id,
      label: e.label,
      type: e.type,
      x: r * Math.sin(phi) * Math.cos(theta),
      y: r * Math.cos(phi),
      z: r * Math.sin(phi) * Math.sin(theta),
    };
  });
}

export default function Graph3D() {
  const mountRef = useRef<HTMLDivElement>(null);
  const activeCaseId = useStore((s) => s.activeCaseId);
  const allEntities = useStore((s) => s.entities);
  const allRelationships = useStore((s) => s.relationships);
  const selectedEntityId = useStore((s) => s.selectedEntityId);
  const setSelectedEntity = useStore((s) => s.setSelectedEntity);
  const typeFilters = useStore((s) => s.typeFilters);
  const graphSearchQuery = useStore((s) => s.graphSearchQuery);
  const highlightedPath = useStore((s) => s.highlightedPath);
  const theme = useStore((s) => s.appearance.theme);
  const accentColor = useStore((s) => s.appearance.accentColor);
  const entityColors = useStore((s) => s.appearance.entityColors);
  const edgeColor = useStore((s) => s.appearance.edgeColor);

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

  const nodes = useMemo(() => layoutNodes(entities), [entities]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bg = theme === 'light' ? 0xf7f7f5 : theme === 'amoled' ? 0x000000 : 0x0b1016;
    scene.background = new THREE.Color(bg);
    scene.fog = new THREE.Fog(bg, 48, 140);

    const camera = new THREE.PerspectiveCamera(50, mount.clientWidth / Math.max(1, mount.clientHeight), 0.1, 400);
    camera.position.set(0, 12, 42);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 8;
    controls.maxDistance = 120;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.45;

    scene.add(new THREE.AmbientLight(0xffffff, 0.55));
    const key = new THREE.DirectionalLight(0xffffff, 1.1);
    key.position.set(20, 30, 18);
    scene.add(key);
    const rim = new THREE.DirectionalLight(accentColor || '#d4a054', 0.35);
    rim.position.set(-16, -8, -12);
    scene.add(rim);

    const nodeGroup = new THREE.Group();
    const meshes: THREE.Mesh[] = [];
    const byId = new Map<string, Node3>();
    const path = new Set(highlightedPath || []);
    const geo = new THREE.SphereGeometry(0.72, 20, 16);
    for (const n of nodes) {
      byId.set(n.id, n);
      const color = entityColors?.[n.type] || ENTITY_COLORS[n.type as EntityType] || '#64748b';
      const selected = n.id === selectedEntityId || path.has(n.id);
      const mat = new THREE.MeshStandardMaterial({
        color,
        roughness: 0.38,
        metalness: 0.12,
        emissive: selected ? color : '#000000',
        emissiveIntensity: selected ? 0.45 : 0,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(n.x, n.y, n.z);
      mesh.userData.id = n.id;
      if (selected) mesh.scale.setScalar(1.28);
      nodeGroup.add(mesh);
      meshes.push(mesh);
    }
    scene.add(nodeGroup);

    const linePos: number[] = [];
    const lineCol: number[] = [];
    const accent = new THREE.Color(accentColor || '#d4a054');
    const base = new THREE.Color(edgeColor || '#64748b');
    for (const r of relationships) {
      const a = byId.get(r.sourceId);
      const b = byId.get(r.targetId);
      if (!a || !b) continue;
      const onPath = path.has(r.sourceId) && path.has(r.targetId);
      const c = onPath ? accent : base;
      linePos.push(a.x, a.y, a.z, b.x, b.y, b.z);
      lineCol.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    if (linePos.length) {
      const lg = new THREE.BufferGeometry();
      lg.setAttribute('position', new THREE.Float32BufferAttribute(linePos, 3));
      lg.setAttribute('color', new THREE.Float32BufferAttribute(lineCol, 3));
      const lines = new THREE.LineSegments(
        lg,
        new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72 })
      );
      scene.add(lines);
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const onClick = (ev: PointerEvent) => {
      if (controls.getDistance && Math.hypot(ev.movementX, ev.movementY) > 4) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(meshes, false);
      setSelectedEntity(hits[0] ? String(hits[0].object.userData.id) : null);
    };
    const onStart = () => {
      controls.autoRotate = false;
    };
    const onEnd = () => {
      window.setTimeout(() => {
        controls.autoRotate = true;
      }, 1800);
    };
    renderer.domElement.addEventListener('pointerdown', onStart);
    renderer.domElement.addEventListener('pointerup', onClick);
    controls.addEventListener('end', onEnd);

    const onResize = () => {
      const w = mount.clientWidth;
      const h = mount.clientHeight;
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(onResize);
    ro.observe(mount);

    let raf = 0;
    const tick = () => {
      controls.update();
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onStart);
      renderer.domElement.removeEventListener('pointerup', onClick);
      controls.removeEventListener('end', onEnd);
      controls.dispose();
      geo.dispose();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry && mesh.geometry !== geo) mesh.geometry.dispose();
        const mat = (mesh as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
      renderer.dispose();
      if (renderer.domElement.parentElement === mount) mount.removeChild(renderer.domElement);
    };
  }, [
    nodes,
    relationships,
    selectedEntityId,
    highlightedPath,
    theme,
    accentColor,
    entityColors,
    edgeColor,
    setSelectedEntity,
  ]);

  return (
    <div ref={mountRef} style={{ width: '100%', height: '100%', position: 'relative' }}>
      <div
        style={{
          position: 'absolute',
          left: 10,
          bottom: 10,
          fontSize: 11,
          color: '#8a8478',
          pointerEvents: 'none',
        }}
      >
        Three.js · drag orbit · click node
      </div>
    </div>
  );
}
