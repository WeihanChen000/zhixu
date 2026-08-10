import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import {
  BoxSelect,
  ExternalLink,
  Focus,
  Maximize2,
  Move,
  Network,
  Pin,
  PinOff,
  Search,
  ZoomIn,
  ZoomOut,
  X,
} from "lucide-react";
import Sigma from "sigma";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../api";
import type { GraphData, GraphNode, NoteSummary } from "../types";

type TaskView = "default" | "gaps" | "project" | "orphans";

const layerColors: Record<string, string> = {
  A: "#7c838b",
  B: "#2f7d61",
  C: "#3e6f9f",
  D: "#806b95",
  other: "#73777c",
};

const learningStateColors: Record<string, string> = {
  unlearned: "#7d8780",
  learning: "#3e6f9f",
  review: "#a45143",
  mastered: "#2f7d61",
};

function graphTypeLabel(type: string) {
  const value = type.toLowerCase();
  if (/paper|literature/.test(value)) return "论文";
  if (/experiment|result|failure/.test(value)) return "实验记录";
  if (/project|research|decision|question/.test(value)) return "研究项目";
  if (/report|output|article|outline/.test(value)) return "创作输出";
  if (/template|rule|system/.test(value)) return "规则模板";
  return "学习笔记";
}

function seededPosition(id: string, index: number, total: number) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = ((hash << 5) - hash + id.charCodeAt(i)) | 0;
  const angle = (index / Math.max(1, total)) * Math.PI * 2 + (Math.abs(hash) % 100) / 100;
  const radius = 5 + (Math.abs(hash >> 3) % 100) / 8;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

function applyTaskView(graph: GraphData, taskView: TaskView): GraphData {
  if (taskView === "default") return graph;
  const nodes = graph.nodes.filter((node) => {
    if (taskView === "gaps") return ["unlearned", "learning"].includes(node.mastery) && node.layer !== "A" && node.layer !== "D";
    if (taskView === "project") return node.type.toLowerCase() === "paper" || node.sourceType === "zotero" || Boolean(node.project) || (node.layer === "C" && /paper|literature|论文|文献/i.test(`${node.id} ${node.label}`));
    return node.degree === 0;
  });
  const ids = new Set(nodes.map((node) => node.id));
  return { ...graph, nodes, edges: graph.edges.filter((edge) => ids.has(edge.source) && ids.has(edge.target)), totalNodes: nodes.length, truncated: false };
}

interface GraphViewProps {
  notes: NoteSummary[];
  onOpenNote: (id: string) => void;
}

export function GraphView({ notes, onOpenNote }: GraphViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Sigma | null>(null);
  const graphRef = useRef<Graph | null>(null);
  const pinnedIdsRef = useRef(new Set<string>());
  const [data, setData] = useState<GraphData>({ nodes: [], edges: [] });
  const [mode, setMode] = useState<"local" | "global">("local");
  const [focusId, setFocusId] = useState(() => notes.find((note) => note.id === "Home")?.id || notes[0]?.id || "");
  const [depth, setDepth] = useState(1);
  const [layer, setLayer] = useState("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [pinnedIds, setPinnedIds] = useState<Set<string>>(new Set());
  const [taskView, setTaskView] = useState<TaskView>("default");

  const searchMatches = useMemo(() => {
    const value = search.trim().toLowerCase();
    if (!value) return [];
    return notes.filter((note) => `${note.title} ${note.id}`.toLowerCase().includes(value)).slice(0, 6);
  }, [notes, search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api.graph({ focus: mode === "local" && taskView === "default" ? focusId : "", depth, layer })
      .then((graph) => {
        if (!cancelled) setData(applyTaskView(graph, taskView));
      })
      .catch((reason) => !cancelled && setError(reason.message || "关系图加载失败"))
      .finally(() => !cancelled && setLoading(false));
    return () => { cancelled = true; };
  }, [mode, focusId, depth, layer, taskView]);

  useEffect(() => {
    if (!containerRef.current || !data.nodes.length) return;
    rendererRef.current?.kill();
    const compactCanvas = containerRef.current.clientWidth < 600;
    const graph = new Graph({ type: "directed", multi: false, allowSelfLoops: false });
    const sortedDegrees = data.nodes.map((node) => node.degree || 0).sort((left, right) => right - left);
    const highDegreeThreshold = Math.max(3, sortedDegrees[Math.min(sortedDegrees.length - 1, Math.max(0, Math.floor(sortedDegrees.length * .1)))] || 3);
    data.nodes.forEach((node, index) => {
      const position = seededPosition(node.id, index, data.nodes.length);
      const labelLimit = compactCanvas ? 24 : 42;
      const displayLabel = node.label.length > labelLimit ? `${node.label.slice(0, labelLimit - 1)}…` : node.label;
      graph.addNode(node.id, {
        ...position,
        label: displayLabel,
        rawLabel: displayLabel,
        size: 4.5 + Math.min(7, Math.log2((node.degree || 0) + 1) * 1.45) + (node.mastery === "mastered" ? 1.2 : node.mastery === "review" ? .7 : 0),
        color: learningStateColors[node.mastery] || layerColors[node.layer] || layerColors.other,
        baseColor: learningStateColors[node.mastery] || layerColors[node.layer] || layerColors.other,
        layer: node.layer,
        graphNode: node,
        fixed: pinnedIdsRef.current.has(node.id),
        pinned: pinnedIdsRef.current.has(node.id),
      });
    });
    data.edges.forEach((edge) => {
      if (graph.hasNode(edge.source) && graph.hasNode(edge.target) && !graph.hasDirectedEdge(edge.source, edge.target)) {
        graph.addDirectedEdgeWithKey(edge.id, edge.source, edge.target, { color: "#d3d8d3", size: 0.65 });
      }
    });

    if (graph.order > 1 && graph.order <= 1800) {
      forceAtlas2.assign(graph, {
        iterations: graph.order < 250 ? 120 : 55,
        settings: { ...forceAtlas2.inferSettings(graph), gravity: 0.08, scalingRatio: graph.order < 250 ? 7 : 12, slowDown: 4 },
      });
    }

    let hoveredNode: string | null = null;
    let selectedNode: string | null = null;
    const renderer = new Sigma(graph, containerRef.current, {
      allowInvalidContainer: true,
      renderEdgeLabels: false,
      labelRenderedSizeThreshold: data.nodes.length > 1200 ? 12 : compactCanvas ? 9 : 8,
      labelDensity: data.nodes.length > 1200 ? 0.45 : compactCanvas ? 0.58 : 0.9,
      labelGridCellSize: compactCanvas ? 150 : 120,
      defaultNodeColor: "#73777c",
      defaultEdgeColor: "#d3d8d3",
      hideEdgesOnMove: data.edges.length > 3000,
      minCameraRatio: 0.06,
      maxCameraRatio: 8,
      nodeReducer: (node, attributes) => {
        const next = { ...attributes };
        const activeNode = hoveredNode || selectedNode;
        const showLabel = node === hoveredNode || node === selectedNode || Boolean(attributes.pinned) || Number((attributes.graphNode as GraphNode).degree || 0) >= highDegreeThreshold;
        next.label = showLabel ? String(attributes.rawLabel) : "";
        next.forceLabel = showLabel;
        if (activeNode && node !== activeNode && !graph.areNeighbors(node, activeNode)) {
          next.color = "#e4e7e4";
          next.size = Number(attributes.size) * .82;
          next.label = "";
          next.zIndex = 0;
        }
        if (node === hoveredNode || node === selectedNode) {
          next.highlighted = true;
          next.size = Number(attributes.size) * 1.28;
          next.zIndex = 2;
          next.label = String(attributes.rawLabel);
          next.forceLabel = true;
        }
        if (attributes.pinned) {
          next.highlighted = true;
          next.forceLabel = true;
          next.zIndex = 3;
        }
        return next;
      },
      edgeReducer: (edge, attributes) => {
        const next = { ...attributes };
        const activeNode = hoveredNode || selectedNode;
        if (activeNode && !graph.extremities(edge).includes(activeNode)) {
          next.color = "#eef0ee";
          next.size = .35;
        } else if (activeNode) {
          next.color = "#5f685f";
          next.size = 1.45;
          next.zIndex = 1;
        }
        return next;
      },
    });

    renderer.on("enterNode", ({ node }) => { hoveredNode = node; renderer.refresh(); });
    renderer.on("leaveNode", () => { hoveredNode = null; renderer.refresh(); });
    renderer.on("clickNode", ({ node }) => {
      selectedNode = node;
      setSelected(graph.getNodeAttribute(node, "graphNode") as GraphNode);
      renderer.refresh();
    });
    let draggedNode: string | null = null;
    const releaseDraggedNode = () => {
      if (!draggedNode) return;
      const node = draggedNode;
      const staysPinned = pinnedIdsRef.current.has(node);
      graph.setNodeAttribute(node, "fixed", staysPinned);
      graph.setNodeAttribute(node, "pinned", staysPinned);
      draggedNode = null;
      containerRef.current?.classList.remove("is-dragging");
      renderer.refresh();
    };
    renderer.on("downNode", ({ node, event }) => {
      draggedNode = node;
      graph.setNodeAttribute(node, "fixed", true);
      graph.setNodeAttribute(node, "pinned", true);
      containerRef.current?.classList.add("is-dragging");
      event.preventSigmaDefault();
      renderer.getCamera().disable();
    });
    renderer.getMouseCaptor().on("mousemovebody", (event) => {
      if (!draggedNode) return;
      event.preventSigmaDefault();
      const position = renderer.viewportToGraph(event);
      graph.mergeNodeAttributes(draggedNode, { x: position.x, y: position.y });
      renderer.refresh({ partialGraph: { nodes: [draggedNode] }, skipIndexation: false });
    });
    renderer.getMouseCaptor().on("mouseup", () => {
      renderer.getCamera().enable();
      releaseDraggedNode();
    });
    renderer.on("doubleClickNode", ({ node, event }) => {
      event.preventSigmaDefault();
      const next = new Set(pinnedIdsRef.current);
      if (next.has(node)) next.delete(node); else next.add(node);
      pinnedIdsRef.current = next;
      setPinnedIds(next);
      graph.mergeNodeAttributes(node, { fixed: next.has(node), pinned: next.has(node) });
      renderer.refresh();
    });
    renderer.on("clickStage", () => {
      selectedNode = null;
      setSelected(null);
      renderer.refresh();
    });
    rendererRef.current = renderer;
    graphRef.current = graph;
    return () => {
      containerRef.current?.classList.remove("is-dragging");
      renderer.kill();
      rendererRef.current = null;
      graphRef.current = null;
    };
  }, [data, onOpenNote]);

  function chooseFocus(note: NoteSummary) {
    setFocusId(note.id);
    setSelected(null);
    setMode("local");
    setTaskView("default");
    setSearch("");
  }

  function cameraZoom(multiplier: number) {
    const renderer = rendererRef.current;
    if (!renderer) return;
    const camera = renderer.getCamera();
    camera.animate({ ratio: camera.ratio * multiplier }, { duration: 180 });
  }

  function togglePinned(id: string) {
    const next = new Set(pinnedIdsRef.current);
    if (next.has(id)) next.delete(id); else next.add(id);
    pinnedIdsRef.current = next;
    setPinnedIds(next);
    if (graphRef.current?.hasNode(id)) graphRef.current.mergeNodeAttributes(id, { fixed: next.has(id), pinned: next.has(id) });
    rendererRef.current?.refresh();
  }

  return (
    <div className="graph-page" ref={shellRef}>
      <header className="page-header graph-header">
        <div>
          <p className="eyebrow">KNOWLEDGE GRAPH</p>
          <h1>关系图谱</h1>
        </div>
        <div className="graph-counts"><strong>{data.nodes.length}</strong> 节点 <span /> <strong>{data.edges.length}</strong> 关系 {data.truncated && <em>已精简</em>}</div>
      </header>

      <div className="graph-toolbar">
        <div className="segmented" aria-label="图谱范围">
          <button className={mode === "local" && taskView === "default" ? "is-active" : ""} onClick={() => { setMode("local"); setTaskView("default"); }}><Focus size={15} />局部</button>
          <button className={mode === "global" && taskView === "default" ? "is-active" : ""} onClick={() => { setMode("global"); setTaskView("default"); }}><Network size={15} />全局</button>
        </div>
        <select className="graph-task-select" value={taskView} onChange={(event) => { setTaskView(event.target.value as TaskView); if (event.target.value !== "default") setMode("global"); }} aria-label="任务图视图">
          <option value="default">全部关系</option>
          <option value="gaps">学习缺口</option>
          <option value="project">项目文献</option>
          <option value="orphans">孤立知识</option>
        </select>
        <div className="graph-search">
          <Search size={15} />
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="查找并聚焦笔记" />
          {!!searchMatches.length && (
            <div className="search-popover">
              {searchMatches.map((note) => <button key={note.id} onClick={() => chooseFocus(note)}><span className={`layer-dot layer-${note.layer}`} />{note.title}<small>{note.id}</small></button>)}
            </div>
          )}
        </div>
        {mode === "local" && (
          <div className="segmented depth-control" aria-label="关系深度">
            {[1, 2, 3].map((value) => <button key={value} className={depth === value ? "is-active" : ""} onClick={() => setDepth(value)}>{value} 跳</button>)}
          </div>
        )}
        <select value={layer} onChange={(event) => setLayer(event.target.value)} aria-label="知识层筛选">
          <option value="all">全部层</option>
          <option value="A">A · 素材</option>
          <option value="B">B · 知识</option>
          <option value="C">C · 项目</option>
          <option value="D">D · 规则</option>
        </select>
      </div>

      <div className={`graph-workspace ${selected ? "has-inspector" : ""}`}>
        <div className="graph-canvas-wrap">
          <div ref={containerRef} className="graph-canvas" />
          {loading && <div className="graph-state"><span className="spinner" />正在排列知识关系</div>}
          {error && <div className="graph-state error-state">{error}</div>}
          {!loading && !error && !data.nodes.length && <div className="graph-state">当前筛选没有节点</div>}
          <div className="graph-floating-tools">
            <button onClick={() => cameraZoom(0.72)} title="放大"><ZoomIn size={16} /></button>
            <button onClick={() => cameraZoom(1.38)} title="缩小"><ZoomOut size={16} /></button>
            <button onClick={() => rendererRef.current?.getCamera().animatedReset({ duration: 220 })} title="适合窗口"><BoxSelect size={16} /></button>
            <button onClick={() => shellRef.current?.requestFullscreen()} title="全屏"><Maximize2 size={16} /></button>
          </div>
          <div className="graph-legend learning-legend">
            <span><Move size={11} />拖动节点</span><span><i className="state-unlearned" />未学习</span><span><i className="state-learning" />学习中</span><span><i className="state-review" />待复习</span><span><i className="state-mastered" />已掌握</span>
          </div>
        </div>

        {selected && <aside className="graph-inspector has-selection">
            <>
              <button className="inspector-close" onClick={() => setSelected(null)} title="关闭详情" aria-label="关闭节点详情"><X size={15} /></button>
              <div className="inspector-topline"><span className={`layer-badge layer-${selected.layer}`}>{selected.layer} 层</span><span>{graphTypeLabel(selected.type)}</span></div>
              <h2>{selected.label}</h2>
              <p className="path-label">{selected.path}</p>
              {!!selected.tags.length && <div className="tag-row">{selected.tags.slice(0, 6).map((tag) => <span key={tag}>{tag}</span>)}</div>}
              <dl className="inspector-metrics"><div><dt>连接</dt><dd>{selected.degree}</dd></div><div><dt>学习状态</dt><dd>{{ unlearned: "未学习", learning: "学习中", review: "待复习", mastered: "已掌握" }[selected.mastery]}</dd></div></dl>
              <div className="inspector-actions">
                <button className="primary-action" onClick={() => onOpenNote(selected.id)}>阅读笔记</button>
                <button onClick={() => { setFocusId(selected.id); setMode("local"); }}>聚焦邻居</button>
                <button onClick={() => togglePinned(selected.id)}>{pinnedIds.has(selected.id) ? <PinOff size={13} /> : <Pin size={13} />}{pinnedIds.has(selected.id) ? "取消固定" : "固定位置"}</button>
                <a href={`obsidian://open?vault=Obsidian%20Vault&file=${encodeURIComponent(selected.id)}`}>在 Obsidian 打开 <ExternalLink size={13} /></a>
              </div>
            </>
        </aside>}
      </div>
    </div>
  );
}
