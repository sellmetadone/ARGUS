import { useEffect, useMemo, useRef } from 'react';
import { useStore } from '../../store/useStore';
import { ENTITY_COLORS, type Entity, type EntityType, type Relationship } from '../../types';
import { emitCanvasDblclick } from './canvasDblTap';

type Camera = { x: number; y: number; zoom: number };

const VERT = `#version 300 es
in vec2 aPos;
in vec2 aCenter;
in vec2 aSize;
in vec4 aColor;
in float aSelected;
uniform vec2 uResolution;
uniform vec2 uCamera;
uniform float uZoom;
out vec4 vColor;
out vec2 vUv;
out float vSelected;
void main() {
  vec2 world = aCenter + aPos * aSize;
  vec2 screen = (world - uCamera) * uZoom + uResolution * 0.5;
  vec2 ndc = (screen / uResolution) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
  vColor = aColor;
  vUv = aPos + 0.5;
  vSelected = aSelected;
}
`;

const FRAG = `#version 300 es
precision mediump float;
in vec4 vColor;
in vec2 vUv;
in float vSelected;
out vec4 outColor;
void main() {
  vec2 d = abs(vUv - 0.5) * 2.0;
  float r = 0.16;
  vec2 q = d - (1.0 - r);
  float dist = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  float aa = fwidth(dist);
  float alpha = 1.0 - smoothstep(-aa, aa, dist);
  if (alpha < 0.01) discard;

  vec3 base = vec3(0.09, 0.09, 0.105);
  vec3 lift = vec3(0.145, 0.14, 0.165);
  vec3 fill = mix(base, lift, smoothstep(1.0, 0.2, vUv.y));
  if (vSelected > 0.5) fill = mix(fill, vec3(0.18, 0.14, 0.26), 0.7);

  float rail = 1.0 - smoothstep(0.028, 0.05, vUv.x);
  fill = mix(fill, vColor.rgb, rail);

  vec2 h = (vUv - vec2(0.92, 0.5)) * vec2(6.5, 2.8);
  float handle = 1.0 - smoothstep(0.45, 0.8, length(h));

  float edge = 1.0 - smoothstep(0.0, aa * 2.0, abs(dist));
  vec3 edgeCol = vSelected > 0.5 ? vColor.rgb : vec3(0.85);
  float edgeA = vSelected > 0.5 ? 1.0 : 0.22;

  vec3 rgb = mix(fill, edgeCol, edge * edgeA);
  rgb = mix(rgb, vec3(1.0), handle * 0.7);
  outColor = vec4(rgb, alpha);
}
`;

const LINE_VERT = `#version 300 es
in vec2 aPos;
in vec4 aColor;
uniform vec2 uResolution;
uniform vec2 uCamera;
uniform float uZoom;
out vec4 vColor;
void main() {
  vec2 screen = (aPos - uCamera) * uZoom + uResolution * 0.5;
  vec2 ndc = (screen / uResolution) * 2.0 - 1.0;
  ndc.y = -ndc.y;
  gl_Position = vec4(ndc, 0.0, 1.0);
  vColor = aColor;
}
`;

const LINE_FRAG = `#version 300 es
precision mediump float;
in vec4 vColor;
out vec4 outColor;
void main() { outColor = vColor; }
`;

function compile(gl: WebGL2RenderingContext, type: number, src: string) {
  const sh = gl.createShader(type);
  if (!sh) throw new Error('shader');
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(gl.getShaderInfoLog(sh) || 'shader compile');
  }
  return sh;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string) {
  const p = gl.createProgram();
  if (!p) throw new Error('program');
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(gl.getProgramInfoLog(p) || 'link');
  }
  return p;
}

function hexToRgba(hex: string, a = 1): [number, number, number, number] {
  const h = hex.replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const v = parseInt(n.slice(0, 6) || '64748b', 16);
  return [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, a];
}

function nodeColor(entity: Entity, custom?: Record<string, string>) {
  return custom?.[entity.type] || ENTITY_COLORS[entity.type as EntityType] || '#8b5cf6';
}

export default function GraphWebGL() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const labelRef = useRef<HTMLCanvasElement>(null);
  const camRef = useRef<Camera>({ x: 0, y: 0, zoom: 1 });
  const dragRef = useRef<{ id: string | null; pan: boolean; linking: boolean; sx: number; sy: number; ox: number; oy: number; moved: boolean }>({
    id: null,
    pan: false,
    linking: false,
    sx: 0,
    sy: 0,
    ox: 0,
    oy: 0,
    moved: false,
  });
  const linkRef = useRef<{ from: string | null; x: number; y: number }>({ from: null, x: 0, y: 0 });
  const lastClick = useRef(0);

  const activeCaseId = useStore((s) => s.activeCaseId);
  const allEntities = useStore((s) => s.entities);
  const allRelationships = useStore((s) => s.relationships);
  const selectedEntityId = useStore((s) => s.selectedEntityId);
  const setSelectedEntity = useStore((s) => s.setSelectedEntity);
  const setSelectedEntities = useStore((s) => s.setSelectedEntities);
  const updateEntityPosition = useStore((s) => s.updateEntityPosition);
  const pushHistory = useStore((s) => s.pushHistory);
  const addRelationship = useStore((s) => s.addRelationship);
  const canvasTool = useStore((s) => s.canvasTool);
  const typeFilters = useStore((s) => s.typeFilters);
  const graphSearchQuery = useStore((s) => s.graphSearchQuery);
  const highlightedPath = useStore((s) => s.highlightedPath);
  const pinnedNodeIds = useStore((s) => s.pinnedNodeIds);
  const accentColor = useStore((s) => s.appearance.accentColor);
  const edgeColor = useStore((s) => s.appearance.edgeColor);
  const theme = useStore((s) => s.appearance.theme);
  const entityColors = useStore((s) => s.appearance.entityColors);
  const showLabels = useStore((s) => s.graphSettings.showLabels);
  const focusMode = useStore((s) => s.graphSettings.focusMode);
  const nodeSize = useStore((s) => s.graphSettings.nodeSize);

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

  const posRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  useEffect(() => {
    const map = posRef.current;
    entities.forEach((e, i) => {
      if (!map.has(e.id)) {
        map.set(e.id, {
          x: typeof e.position?.x === 'number' ? e.position.x : 160 + (i % 5) * 220,
          y: typeof e.position?.y === 'number' ? e.position.y : 120 + Math.floor(i / 5) * 140,
        });
      } else if (e.position && dragRef.current.id !== e.id) {
        map.set(e.id, { x: e.position.x, y: e.position.y });
      }
    });
    for (const id of [...map.keys()]) {
      if (!entities.some((e) => e.id === id)) map.delete(id);
    }
  }, [entities]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const labels = labelRef.current;
    if (!canvas || !labels) return;
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, premultipliedAlpha: false });
    if (!gl) {
      console.warn('[ARGUS] WebGL2 unavailable');
      return;
    }
    const lctx = labels.getContext('2d');
    const nodeProg = program(gl, VERT, FRAG);
    const lineProg = program(gl, LINE_VERT, LINE_FRAG);
    const nodeBuf = gl.createBuffer();
    const lineBuf = gl.createBuffer();
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

    let raf = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      labels.width = canvas.width;
      labels.height = canvas.height;
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const screenToWorld = (sx: number, sy: number) => {
      const rect = canvas.getBoundingClientRect();
      const x = sx - rect.left;
      const y = sy - rect.top;
      const cam = camRef.current;
      return {
        x: (x - canvas.clientWidth / 2) / cam.zoom + cam.x,
        y: (y - canvas.clientHeight / 2) / cam.zoom + cam.y,
      };
    };

    const hit = (wx: number, wy: number) => {
      const scale = Math.max(0.85, Math.min(1.25, nodeSize || 1));
      const hw = 110 * scale;
      const hh = 38 * scale;
      let best: string | null = null;
      for (const e of entities) {
        const p = posRef.current.get(e.id);
        if (!p) continue;
        if (Math.abs(wx - p.x) <= hw && Math.abs(wy - p.y) <= hh) best = e.id;
      }
      return best;
    };

    const draw = () => {
      const dpr = canvas.width / Math.max(1, canvas.clientWidth);
      const bg = theme === 'light' ? [0.97, 0.96, 0.99, 1] : theme === 'amoled' ? [0, 0, 0, 1] : [0.043, 0.035, 0.071, 1];
      gl.clearColor(bg[0], bg[1], bg[2], 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const cam = camRef.current;
      const res: [number, number] = [canvas.width, canvas.height];
      const camPx: [number, number] = [cam.x, cam.y];
      const zoom = cam.zoom * dpr;

      const path = highlightedPath || [];
      const focus = focusMode && selectedEntityId
        ? new Set([selectedEntityId, ...relationships.filter((r) => r.sourceId === selectedEntityId || r.targetId === selectedEntityId).flatMap((r) => [r.sourceId, r.targetId])])
        : null;

      const lineVerts: number[] = [];
      const edgeRgb = hexToRgba(edgeColor || '#d8b4fe', 0.95);
      const accent = hexToRgba(accentColor || '#c4b5fd', 1);
      const pushSeg = (ax: number, ay: number, bx: number, by: number, c: number[], w: number) => {
        const dx = bx - ax, dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        const nx = (-dy / len) * w, ny = (dx / len) * w;
        lineVerts.push(
          ax + nx, ay + ny, c[0], c[1], c[2], c[3],
          ax - nx, ay - ny, c[0], c[1], c[2], c[3],
          bx + nx, by + ny, c[0], c[1], c[2], c[3],
          ax - nx, ay - ny, c[0], c[1], c[2], c[3],
          bx - nx, by - ny, c[0], c[1], c[2], c[3],
          bx + nx, by + ny, c[0], c[1], c[2], c[3],
        );
      };
      const pushArrow = (x: number, y: number, dx: number, dy: number, c: number[]) => {
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        const px = -uy, py = ux;
        const tip = 11;
        const wing = 6;
        const bx = x - ux * tip, by = y - uy * tip;
        lineVerts.push(
          x, y, c[0], c[1], c[2], c[3],
          bx + px * wing, by + py * wing, c[0], c[1], c[2], c[3],
          bx - px * wing, by - py * wing, c[0], c[1], c[2], c[3],
        );
      };
      const pushCurve = (ax: number, ay: number, bx: number, by: number, c: number[], alpha: number, arrow: boolean) => {
        const dx = bx - ax, dy = by - ay;
        const len = Math.hypot(dx, dy) || 1;
        const bend = Math.min(48, len * 0.18);
        const nx = -dy / len, ny = dx / len;
        const c1x = ax + dx * 0.35 + nx * bend;
        const c1y = ay + dy * 0.35 + ny * bend;
        const c2x = ax + dx * 0.7 + nx * bend * 0.4;
        const c2y = ay + dy * 0.7 + ny * bend * 0.4;
        const steps = 18;
        let px = ax, py = ay;
        const col = [c[0], c[1], c[2], alpha];
        for (let i = 1; i <= steps; i++) {
          const t = i / steps;
          const u = 1 - t;
          const x = u*u*u*ax + 3*u*u*t*c1x + 3*u*t*t*c2x + t*t*t*bx;
          const y = u*u*u*ay + 3*u*u*t*c1y + 3*u*t*t*c2y + t*t*t*by;
          pushSeg(px, py, x, y, col, 2.4);
          px = x; py = y;
        }
        if (arrow) pushArrow(bx, by, bx - c2x, by - c2y, col);
      };
      for (const r of relationships) {
        const a = posRef.current.get(r.sourceId);
        const b = posRef.current.get(r.targetId);
        if (!a || !b) continue;
        const onPath = path.includes(r.sourceId) && path.includes(r.targetId);
        const dim = focus && !(focus.has(r.sourceId) && focus.has(r.targetId));
        const c = onPath ? accent : edgeRgb;
        pushCurve(a.x, a.y, b.x, b.y, c, dim ? 0.15 : c[3], true);
      }
      const link = linkRef.current;
      if (link.from) {
        const a = posRef.current.get(link.from);
        if (a) pushCurve(a.x, a.y, link.x, link.y, accent, 1, false);
      }
      gl.useProgram(lineProg);
      gl.uniform2f(gl.getUniformLocation(lineProg, 'uResolution'), res[0], res[1]);
      gl.uniform2f(gl.getUniformLocation(lineProg, 'uCamera'), camPx[0], camPx[1]);
      gl.uniform1f(gl.getUniformLocation(lineProg, 'uZoom'), zoom);
      gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lineVerts), gl.DYNAMIC_DRAW);
      const lp = gl.getAttribLocation(lineProg, 'aPos');
      const lc = gl.getAttribLocation(lineProg, 'aColor');
      gl.enableVertexAttribArray(lp);
      gl.vertexAttribPointer(lp, 2, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(lc);
      gl.vertexAttribPointer(lc, 4, gl.FLOAT, false, 24, 8);
      gl.drawArrays(gl.TRIANGLES, 0, lineVerts.length / 6);

      const scale = Math.max(0.85, Math.min(1.25, nodeSize || 1));
      const w = 220 * scale;
      const h = 76 * scale;
      const nodeVerts: number[] = [];
      const quad = [
        [-0.5, -0.5], [0.5, -0.5], [0.5, 0.5],
        [-0.5, -0.5], [0.5, 0.5], [-0.5, 0.5],
      ];
      for (const e of entities) {
        const p = posRef.current.get(e.id);
        if (!p) continue;
        const selected = e.id === selectedEntityId || path.includes(e.id);
        const dim = focus ? !focus.has(e.id) : false;
        const col = hexToRgba(nodeColor(e, entityColors), dim ? 0.25 : 1);
        const sel = selected ? 1 : 0;
        for (const [qx, qy] of quad) {
          nodeVerts.push(qx, qy, p.x, p.y, w, h, col[0], col[1], col[2], col[3], sel);
        }
      }
      gl.useProgram(nodeProg);
      gl.uniform2f(gl.getUniformLocation(nodeProg, 'uResolution'), res[0], res[1]);
      gl.uniform2f(gl.getUniformLocation(nodeProg, 'uCamera'), camPx[0], camPx[1]);
      gl.uniform1f(gl.getUniformLocation(nodeProg, 'uZoom'), zoom);
      gl.bindBuffer(gl.ARRAY_BUFFER, nodeBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(nodeVerts), gl.DYNAMIC_DRAW);
      const stride = 44;
      const bind = (name: string, size: number, offset: number) => {
        const loc = gl.getAttribLocation(nodeProg, name);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
      };
      bind('aPos', 2, 0);
      bind('aCenter', 2, 8);
      bind('aSize', 2, 16);
      bind('aColor', 4, 24);
      bind('aSelected', 1, 40);
      gl.drawArrays(gl.TRIANGLES, 0, nodeVerts.length / 11);

      if (lctx && showLabels) {
        lctx.setTransform(1, 0, 0, 1, 0, 0);
        lctx.clearRect(0, 0, labels.width, labels.height);
        lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        lctx.textBaseline = 'middle';
        for (const e of entities) {
          const p = posRef.current.get(e.id);
          if (!p) continue;
          const sx = (p.x - cam.x) * cam.zoom + canvas.clientWidth / 2;
          const sy = (p.y - cam.y) * cam.zoom + canvas.clientHeight / 2;
          if (sx < -200 || sy < -40 || sx > canvas.clientWidth + 200 || sy > canvas.clientHeight + 40) continue;
          const dim = focus ? !focus.has(e.id) : false;
          lctx.globalAlpha = dim ? 0.3 : 1;
          const left = sx - w * 0.36;
          const type = String(e.type || '').toUpperCase();
          lctx.font = `600 ${9 * scale}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          const tw = lctx.measureText(type).width;
          lctx.fillStyle = 'rgba(167,139,250,0.16)';
          lctx.beginPath();
          lctx.roundRect(left - 4, sy - 18 * scale, tw + 10, 14 * scale, 4);
          lctx.fill();
          lctx.fillStyle = theme === 'light' ? '#6d28d9' : '#ddd6fe';
          lctx.fillText(type, left, sy - 9 * scale);
          lctx.fillStyle = theme === 'light' ? '#18181b' : '#fafafa';
          lctx.font = `560 ${13 * scale}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
          const title = (e.label || e.id).slice(0, 24);
          lctx.fillText(title, left, sy + 10 * scale);
        }
        lctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    const onWheel = (ev: WheelEvent) => {
      ev.preventDefault();
      const before = screenToWorld(ev.clientX, ev.clientY);
      const cam = camRef.current;
      const next = Math.min(2.8, Math.max(0.18, cam.zoom * (ev.deltaY > 0 ? 0.92 : 1.08)));
      cam.zoom = next;
      const after = screenToWorld(ev.clientX, ev.clientY);
      cam.x += before.x - after.x;
      cam.y += before.y - after.y;
    };
    const onDown = (ev: PointerEvent) => {
      const world = screenToWorld(ev.clientX, ev.clientY);
      const id = hit(world.x, world.y);
      let linking = false;
      if (id) {
        const p = posRef.current.get(id);
        const scale = Math.max(0.85, Math.min(1.25, nodeSize || 1));
        const halfW = 110 * scale;
        const nearRight = p ? world.x > p.x + halfW * 0.55 : false;
        linking = canvasTool === 'connect' || ev.altKey || nearRight;
      }
      const pan = !linking && (canvasTool === 'hand' || ev.button === 1 || ev.shiftKey || !id);
      dragRef.current = {
        id: pan ? null : id,
        pan,
        linking,
        sx: ev.clientX,
        sy: ev.clientY,
        ox: pan ? camRef.current.x : posRef.current.get(id!)?.x || 0,
        oy: pan ? camRef.current.y : posRef.current.get(id!)?.y || 0,
        moved: false,
      };
      if (linking && id) {
        linkRef.current = { from: id, x: world.x, y: world.y };
      } else {
        linkRef.current = { from: null, x: 0, y: 0 };
      }
      canvas.setPointerCapture(ev.pointerId);
    };
    const onMove = (ev: PointerEvent) => {
      const d = dragRef.current;
      if (!d.pan && !d.id) return;
      const dx = (ev.clientX - d.sx) / camRef.current.zoom;
      const dy = (ev.clientY - d.sy) / camRef.current.zoom;
      if (Math.hypot(ev.clientX - d.sx, ev.clientY - d.sy) > 3) d.moved = true;
      if (d.linking && d.id) {
        const world = screenToWorld(ev.clientX, ev.clientY);
        linkRef.current = { from: d.id, x: world.x, y: world.y };
        return;
      }
      if (d.pan) {
        camRef.current.x = d.ox - dx;
        camRef.current.y = d.oy - dy;
      } else if (d.id && !(pinnedNodeIds || []).includes(d.id)) {
        posRef.current.set(d.id, { x: d.ox + dx, y: d.oy + dy });
      }
    };
    const onUp = (ev: PointerEvent) => {
      const d = dragRef.current;
      const world = screenToWorld(ev.clientX, ev.clientY);
      const id = hit(world.x, world.y);
      if (d.linking && d.id) {
        if (id && id !== d.id && activeCaseId) {
          const rel: Relationship = {
            id: `rel-${Date.now()}`,
            type: 'related_to',
            sourceId: d.id,
            targetId: id,
            caseId: activeCaseId,
            properties: {},
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          };
          addRelationship(rel);
        }
        linkRef.current = { from: null, x: 0, y: 0 };
        setSelectedEntity(id || d.id);
        setSelectedEntities((id || d.id) ? [id || d.id] : []);
      } else if (d.id && d.moved && !d.pan) {
        const p = posRef.current.get(d.id);
        if (p) {
          updateEntityPosition(d.id, p);
          pushHistory(`Move ${d.id}`);
        }
      } else if (!d.moved) {
        const now = Date.now();
        if (!id && now - lastClick.current < 320) {
          emitCanvasDblclick({ flowX: world.x, flowY: world.y, screenX: ev.clientX, screenY: ev.clientY });
          lastClick.current = 0;
        } else {
          lastClick.current = now;
          setSelectedEntity(id);
          setSelectedEntities(id ? [id] : []);
        }
      }
      dragRef.current = { id: null, pan: false, linking: false, sx: 0, sy: 0, ox: 0, oy: 0, moved: false };
      linkRef.current = { from: null, x: 0, y: 0 };
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      gl.deleteProgram(nodeProg);
      gl.deleteProgram(lineProg);
      gl.deleteBuffer(nodeBuf);
      gl.deleteBuffer(lineBuf);
    };
  }, [
    entities,
    relationships,
    selectedEntityId,
    highlightedPath,
    pinnedNodeIds,
    accentColor,
    edgeColor,
    theme,
    entityColors,
    showLabels,
    focusMode,
    nodeSize,
    canvasTool,
    activeCaseId,
    updateEntityPosition,
    pushHistory,
    addRelationship,
    setSelectedEntity,
    setSelectedEntities,
  ]);

  return (
    <div className="graph-surface" style={{ width: '100%', height: '100%', position: 'relative', background: 'var(--graph-bg, #0b0912)' }}>
      <canvas ref={canvasRef} style={{ width: '100%', height: '100%', display: 'block', touchAction: 'none' }} />
      <canvas ref={labelRef} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} />
      <div className="graph-vignette" />
      <div className="graph-webgl-badge">тяни правый край карточки, чтобы связать</div>
    </div>
  );
}
