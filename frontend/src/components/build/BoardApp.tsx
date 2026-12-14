import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  useNodesState,
  useEdgesState,
  addEdge,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  BackgroundVariant,
  MarkerType,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { Plus, Type, Trash2 } from "lucide-react";
import { BuildNode, type BuildNodeData } from "./BuildNode";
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

type Menu = { sx: number; sy: number; wx: number; wy: number } | null;
type Persist = { cases: BoardCase[]; activeId: string };

const nodeTypes = { build: BuildNode };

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

function toFlowNodes(nodes: BoardNode[]): Node[] {
  return nodes.map((n) => ({
    id: n.id,
    type: "build",
    position: { x: n.x, y: n.y },
    data: { kind: n.kind, label: n.label, extras: n.extras } satisfies BuildNodeData,
  }));
}

function toFlowEdges(edges: BoardCase["edges"]): Edge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.from,
    target: e.to,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
    style: { stroke: "var(--md-sys-color-outline, #8d9199)", strokeWidth: 1.4 },
  }));
}

function fromFlow(nodes: Node[], edges: Edge[], base: BoardCase): BoardCase {
  return {
    ...base,
    nodes: nodes.map((n) => {
      const d = n.data as BuildNodeData;
      return {
        id: n.id,
        kind: d.kind,
        label: d.label,
        extras: d.extras || [],
        x: Math.round(n.position.x),
        y: Math.round(n.position.y),
      };
    }),
    edges: edges.map((e) => ({ id: e.id, from: e.source, to: e.target })),
  };
}

export default function BoardApp() {
  const seed = useMemo(() => demoCase(), []);
  const [cases, setCases] = useState<BoardCase[]>([seed]);
  const [activeId, setActiveId] = useState(seed.id);
  const [ready, setReady] = useState(false);
  const [menu, setMenu] = useState<Menu>(null);
  const [picker, setPicker] = useState<Menu>(null);
  const [caseName, setCaseName] = useState("");
  const [naming, setNaming] = useState(false);
  const lastPane = useRef({ t: 0, x: 0, y: 0 });
  const { screenToFlowPosition, fitView } = useReactFlow();

  const active = cases.find((c) => c.id === activeId) ?? cases[0];
  const [nodes, setNodes, onNodesChange] = useNodesState(toFlowNodes(active.nodes));
  const [edges, setEdges, onEdgesChange] = useEdgesState(toFlowEdges(active.edges));

  useEffect(() => {
    const saved = loadPersist();
    if (saved) {
      setCases(saved.cases);
      setActiveId(saved.activeId);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const c = cases.find((x) => x.id === activeId) ?? cases[0];
    setNodes(toFlowNodes(c.nodes));
    setEdges(toFlowEdges(c.edges));
    const t = window.setTimeout(() => fitView({ padding: 0.2, duration: 180 }), 40);
    return () => window.clearTimeout(t);
  }, [activeId, ready]);

  useEffect(() => {
    if (!ready) return;
    setCases((prev) =>
      prev.map((c) => (c.id === activeId ? fromFlow(nodes, edges, c) : c))
    );
  }, [nodes, edges]);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ cases, activeId }));
  }, [cases, activeId, ready]);

  const selectedNode = nodes.find((n) => n.selected);
  const selectedData = selectedNode ? (selectedNode.data as BuildNodeData) : null;

  const addNode = useCallback(
    (kind: Kind | "text", wx: number, wy: number) => {
      const id = `n-${Math.random().toString(36).slice(2, 8)}`;
      const label = kind === "text" ? "Текст" : kindPrefix(kind).replace(/:$/, "");
      setNodes((nds) => [
        ...nds,
        {
          id,
          type: "build",
          position: { x: wx - 40, y: wy - 20 },
          data: { kind, label, extras: [] } satisfies BuildNodeData,
          selected: true,
        },
      ]);
    },
    [setNodes]
  );

  const onConnect = useCallback(
    (params: Connection) => {
      if (!params.source || !params.target || params.source === params.target) return;
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            id: `e-${Math.random().toString(36).slice(2, 7)}`,
            markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
            style: { stroke: "var(--md-sys-color-outline, #8d9199)", strokeWidth: 1.4 },
          },
          eds
        )
      );
    },
    [setEdges]
  );

  function openMenu(clientX: number, clientY: number) {
    const pos = screenToFlowPosition({ x: clientX, y: clientY });
    setMenu({ sx: clientX, sy: clientY, wx: pos.x, wy: pos.y });
    setPicker(null);
  }

  function onPaneClick(e: React.MouseEvent) {
    const now = Date.now();
    const dist = Math.hypot(e.clientX - lastPane.current.x, e.clientY - lastPane.current.y);
    if (now - lastPane.current.t < 320 && dist < 28) {
      openMenu(e.clientX, e.clientY);
    }
    lastPane.current = { t: now, x: e.clientX, y: e.clientY };
  }

  function updateSelected(patch: Partial<BuildNodeData>) {
    if (!selectedNode) return;
    setNodes((nds) =>
      nds.map((n) =>
        n.id === selectedNode.id ? { ...n, data: { ...(n.data as BuildNodeData), ...patch } } : n
      )
    );
  }

  function removeSelected() {
    if (!selectedNode) return;
    setNodes((nds) => nds.filter((n) => n.id !== selectedNode.id));
    setEdges((eds) => eds.filter((e) => e.source !== selectedNode.id && e.target !== selectedNode.id));
  }

  function addFromPalette(kind: Kind | "text") {
    const pos = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 });
    addNode(kind, pos.x, pos.y);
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
        <span style={{ marginLeft: "auto", fontSize: 12, opacity: 0.65 }}>React Flow · двойной клик — меню</span>
      </header>

      <div className="build-body">
        <aside className="build-palette">
          {KINDS.map((k) => (
            <button key={k.id} type="button" onClick={() => addFromPalette(k.id)}>
              <span className="prefix">{k.hint}</span> {k.label}
            </button>
          ))}
          <button type="button" onClick={() => addFromPalette("text")}>
            <Type size={14} /> Текст
          </button>
        </aside>

        <section className="board-dots" style={{ flex: 1, minWidth: 0 }}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            nodeTypes={nodeTypes}
            onPaneClick={onPaneClick}
            onPaneDoubleClick={(e) => openMenu(e.clientX, e.clientY)}
            fitView
            deleteKeyCode={["Backspace", "Delete"]}
            proOptions={{ hideAttribution: true }}
          >
            <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
            <Controls />
            <MiniMap pannable zoomable style={{ height: 90 }} />
          </ReactFlow>
        </section>

        {selectedData && selectedNode && (
          <aside className="build-inspector">
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span style={{ fontSize: 11, opacity: 0.7, letterSpacing: "0.04em" }}>
                {selectedData.kind === "text" ? "ТЕКСТ" : kindPrefix(selectedData.kind).toUpperCase()}
              </span>
              <button type="button" className="btn btn-icon" onClick={removeSelected} aria-label="Удалить">
                <Trash2 size={14} />
              </button>
            </div>
            <label style={{ fontSize: 12, opacity: 0.7 }}>Значение</label>
            <input value={selectedData.label} onChange={(e) => updateSelected({ label: e.target.value })} />
            {selectedData.kind !== "text" && (
              <>
                <label style={{ fontSize: 12, opacity: 0.7 }}>Дополнительно (по строке)</label>
                <textarea
                  rows={4}
                  value={(selectedData.extras || []).join("\n")}
                  onChange={(e) => updateSelected({ extras: e.target.value.split("\n").filter(Boolean) })}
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
          <form
            className="naming-sheet"
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              const name = caseName.trim() || "Новый кейс";
              const next = emptyCase(name);
              setCases((prev) => [...prev, next]);
              setActiveId(next.id);
              setNaming(false);
              setCaseName("");
            }}
          >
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
