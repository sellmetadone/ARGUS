import { useEffect, useMemo, useRef, useState } from "react";
import { Plus, Type, Trash2, Link2, MousePointer2 } from "lucide-react";
import {
  KINDS,
  STORAGE_KEY,
  demoCase,
  emptyCase,
  kindPrefix,
  type BoardCase,
  type BoardNode,
  type Kind,
} from "./model";
import "./build.css";

type Tool = "select" | "link";
type Menu = { sx: number; sy: number; wx: number; wy: number } | null;
type Persist = { cases: BoardCase[]; activeId: string };

function loadPersist(): Persist | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Persist;
    if (!data.cases?.length || !data.activeId) return null;
    return data;
  } catch {
    return null;
  }
}

function nodeCenter(n: BoardNode) {
  const w = n.kind === "text" ? 200 : 220;
  const h = 36 + (n.extras.length ? n.extras.length * 16 : 0) + (n.kind === "text" ? 28 : 48);
  return { x: n.x + w / 2, y: n.y + h / 2 };
}

export default function BoardApp() {
  const seed = useMemo(() => demoCase(), []);
  const [cases, setCases] = useState<BoardCase[]>([seed]);
  const [activeId, setActiveId] = useState(seed.id);
  const [tool, setTool] = useState<Tool>("select");
  const [selected, setSelected] = useState<string | null>(null);
  const [linkFrom, setLinkFrom] = useState<string | null>(null);
  const [menu, setMenu] = useState<Menu>(null);
  const [picker, setPicker] = useState<Menu>(null);
  const [caseName, setCaseName] = useState("");
  const [naming, setNaming] = useState(false);
  const [pan, setPan] = useState({ x: 24, y: 20 });
  const [zoom, setZoom] = useState(1);
  const [ready, setReady] = useState(false);
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{ mode: "pan" | "node"; id?: string; sx: number; sy: number; ox: number; oy: number; moved: boolean } | null>(null);
  const lastTap = useRef({ t: 0, x: 0, y: 0 });

  const active = cases.find((c) => c.id === activeId) ?? cases[0];
  const selectedNode = active.nodes.find((n) => n.id === selected) ?? null;

  useEffect(() => {
    const saved = loadPersist();
    if (saved) {
      setCases(saved.cases);
      setActiveId(saved.activeId);
    }
    if (window.matchMedia("(max-width: 760px)").matches) {
      setZoom(0.55);
      setPan({ x: 12, y: 8 });
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ cases, activeId }));
  }, [cases, activeId, ready]);

  function updateCase(mut: (c: BoardCase) => BoardCase) {
    setCases((prev) => prev.map((c) => (c.id === activeId ? mut(c) : c)));
  }

  function addNode(kind: Kind | "text", wx: number, wy: number) {
    const id = `n-${Math.random().toString(36).slice(2, 8)}`;
    const node: BoardNode = {
      id,
      kind,
      label: kind === "text" ? "Текст" : kindPrefix(kind).replace(/:$/, ""),
      extras: [],
      x: Math.round(wx - 40),
      y: Math.round(wy - 20),
    };
    updateCase((c) => ({ ...c, nodes: [...c.nodes, node] }));
    setSelected(id);
  }

  function updateNode(id: string, patch: Partial<BoardNode>) {
    updateCase((c) => ({ ...c, nodes: c.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)) }));
  }

  function removeSelected() {
    if (!selected) return;
    updateCase((c) => ({
      ...c,
      nodes: c.nodes.filter((n) => n.id !== selected),
      edges: c.edges.filter((e) => e.from !== selected && e.to !== selected),
    }));
    setSelected(null);
  }

  function openMenu(clientX: number, clientY: number) {
    const rect = viewport.current?.getBoundingClientRect();
    const wx = rect ? (clientX - rect.left - pan.x) / zoom : 200;
    const wy = rect ? (clientY - rect.top - pan.y) / zoom : 160;
    setMenu({ sx: clientX, sy: clientY, wx, wy });
    setPicker(null);
  }

  function onBoardPointerDown(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest("[data-node]")) return;
    if (tool === "link") return;
    drag.current = { mode: "pan", sx: e.clientX, sy: e.clientY, ox: pan.x, oy: pan.y, moved: false };
  }

  function onBoardPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d) return;
    if (d.mode === "pan") {
      const dx = e.clientX - d.sx;
      const dy = e.clientY - d.sy;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) d.moved = true;
      setPan({ x: d.ox + dx, y: d.oy + dy });
    } else if (d.mode === "node" && d.id) {
      const dx = (e.clientX - d.sx) / zoom;
      const dy = (e.clientY - d.sy) / zoom;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) d.moved = true;
      updateNode(d.id, { x: Math.round(d.ox + dx), y: Math.round(d.oy + dy) });
    }
  }

  function onBoardPointerUp(e: React.PointerEvent) {
    const d = drag.current;
    drag.current = null;
    if ((e.target as HTMLElement).closest("[data-node]")) return;
    const tap = !d || (d.mode === "pan" && !d.moved);
    if (!tap) return;
    const now = Date.now();
    const dist = Math.hypot(e.clientX - lastTap.current.x, e.clientY - lastTap.current.y);
    if (now - lastTap.current.t < 320 && dist < 24) {
      openMenu(e.clientX, e.clientY);
    }
    lastTap.current = { t: now, x: e.clientX, y: e.clientY };
  }

  function onNodePointerDown(e: React.PointerEvent, node: BoardNode) {
    e.stopPropagation();
    if (tool === "link") {
      if (!linkFrom) {
        setLinkFrom(node.id);
        setSelected(node.id);
      } else if (linkFrom !== node.id) {
        const id = `e-${Math.random().toString(36).slice(2, 7)}`;
        updateCase((c) => ({ ...c, edges: [...c.edges, { id, from: linkFrom, to: node.id }] }));
        setLinkFrom(null);
      }
      return;
    }
    setSelected(node.id);
    drag.current = { mode: "node", id: node.id, sx: e.clientX, sy: e.clientY, ox: node.x, oy: node.y, moved: false };
  }

  return (
    <div className="build-root">
      <header className="build-header">
        <select value={activeId} onChange={(e) => setActiveId(e.target.value)}>
          {cases.map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
        <button type="button" className="btn btn-ghost" onClick={() => setNaming(true)}>Новый</button>
        <button type="button" className={`btn btn-icon ${tool === "select" ? "active" : ""}`} onClick={() => setTool("select")} title="Выбор"><MousePointer2 size={16} /></button>
        <button type="button" className={`btn btn-icon ${tool === "link" ? "active" : ""}`} onClick={() => { setTool("link"); setLinkFrom(null); }} title="Связь"><Link2 size={16} /></button>
        <span style={{ marginLeft: "auto", fontSize: 12, opacity: 0.7 }}>{Math.round(zoom * 100)}%</span>
      </header>

      <div className="build-body">
        <aside className="build-palette">
          {KINDS.map((k) => (
            <button key={k.id} type="button" onClick={() => {
              const rect = viewport.current?.getBoundingClientRect();
              const wx = rect ? (rect.width / 2 - pan.x) / zoom : 240;
              const wy = rect ? (rect.height / 2 - pan.y) / zoom : 180;
              addNode(k.id, wx, wy);
            }}>
              <span className="prefix">{k.hint}</span> {k.label}
            </button>
          ))}
          <button type="button" onClick={() => {
            const rect = viewport.current?.getBoundingClientRect();
            const wx = rect ? (rect.width / 2 - pan.x) / zoom : 240;
            const wy = rect ? (rect.height / 2 - pan.y) / zoom : 180;
            addNode("text", wx, wy);
          }}>
            <Type size={14} /> Текст
          </button>
        </aside>

        <section
          ref={viewport}
          className="board-dots"
          onPointerDown={onBoardPointerDown}
          onPointerMove={onBoardPointerMove}
          onPointerUp={onBoardPointerUp}
          onDoubleClick={(e) => {
            if ((e.target as HTMLElement).closest("[data-node]")) return;
            openMenu(e.clientX, e.clientY);
          }}
          onWheel={(e) => {
            e.preventDefault();
            setZoom((z) => Math.min(1.8, Math.max(0.45, z + (e.deltaY < 0 ? 0.08 : -0.08))));
          }}
        >
          <div className="board-world" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
            <svg style={{ position: "absolute", overflow: "visible", pointerEvents: "none" }} width="1" height="1">
              {active.edges.map((edge) => {
                const a = active.nodes.find((n) => n.id === edge.from);
                const b = active.nodes.find((n) => n.id === edge.to);
                if (!a || !b) return null;
                const ca = nodeCenter(a);
                const cb = nodeCenter(b);
                return <line key={edge.id} x1={ca.x} y1={ca.y} x2={cb.x} y2={cb.y} stroke="currentColor" strokeWidth={1.25} opacity={0.55} />;
              })}
            </svg>
            {active.nodes.map((node) =>
              node.kind === "text" ? (
                <article
                  key={node.id}
                  data-node
                  className={`text-slip ${selected === node.id ? "entity-card is-on" : ""}`}
                  style={{ position: "absolute", left: node.x, top: node.y }}
                  onPointerDown={(e) => onNodePointerDown(e, node)}
                >
                  {node.label}
                </article>
              ) : (
                <article
                  key={node.id}
                  data-node
                  className={`entity-card ${selected === node.id || linkFrom === node.id ? "is-on" : ""}`}
                  style={{ position: "absolute", left: node.x, top: node.y }}
                  onPointerDown={(e) => onNodePointerDown(e, node)}
                >
                  <p className="prefix">{kindPrefix(node.kind)}</p>
                  <p className="node-label">{node.label}</p>
                  {node.extras.length > 0 && (
                    <ul className="extras">
                      {node.extras.map((line) => <li key={line}>{line}</li>)}
                    </ul>
                  )}
                </article>
              ),
            )}
          </div>
        </section>

        {selectedNode && (
          <aside className="build-inspector">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span style={{ fontSize: 11, opacity: 0.7, letterSpacing: "0.04em" }}>
                {selectedNode.kind === "text" ? "ТЕКСТ" : kindPrefix(selectedNode.kind).toUpperCase()}
              </span>
              <button type="button" className="btn btn-icon" onClick={removeSelected} aria-label="Удалить"><Trash2 size={14} /></button>
            </div>
            <label style={{ fontSize: 12, opacity: 0.7 }}>Значение</label>
            <input
              value={selectedNode.label}
              onChange={(e) => updateNode(selectedNode.id, { label: e.target.value })}
            />
            {selectedNode.kind !== "text" && (
              <>
                <label style={{ fontSize: 12, opacity: 0.7 }}>Дополнительно (по строке)</label>
                <textarea
                  rows={4}
                  value={selectedNode.extras.join("\n")}
                  onChange={(e) => updateNode(selectedNode.id, { extras: e.target.value.split("\n").filter(Boolean) })}
                />
              </>
            )}
          </aside>
        )}
      </div>

      {menu && (
        <div className="float-menu" style={{ left: menu.sx, top: menu.sy }} onMouseDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => { setPicker(menu); setMenu(null); }}>
            <Plus size={16} /> Добавить карточку
          </button>
          <button type="button" onClick={() => { addNode("text", menu.wx, menu.wy); setMenu(null); }}>
            <Type size={16} /> Добавить текст
          </button>
        </div>
      )}

      {picker && (
        <div className="float-menu" style={{ left: picker.sx, top: picker.sy, maxHeight: 320, overflow: "auto" }} onMouseDown={(e) => e.stopPropagation()}>
          {KINDS.map((k) => (
            <button key={k.id} type="button" onClick={() => { addNode(k.id, picker.wx, picker.wy); setPicker(null); }}>
              <span className="prefix">{k.hint}</span> {k.label}
            </button>
          ))}
        </div>
      )}

      {naming && (
        <div className="naming-overlay" onClick={() => setNaming(false)}>
          <form className="naming-sheet" onClick={(e) => e.stopPropagation()} onSubmit={(e) => {
            e.preventDefault();
            const name = caseName.trim() || "Новый кейс";
            const next = emptyCase(name);
            setCases((prev) => [...prev, next]);
            setActiveId(next.id);
            setSelected(null);
            setNaming(false);
            setCaseName("");
          }}>
            <p style={{ margin: "0 0 10px", fontWeight: 500 }}>Новый кейс</p>
            <input autoFocus placeholder="Название" value={caseName} onChange={(e) => setCaseName(e.target.value)} style={{ width: "100%", marginBottom: 10 }} />
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="btn btn-ghost" onClick={() => setNaming(false)}>Отмена</button>
              <button type="submit" className="btn btn-filled">Создать</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
