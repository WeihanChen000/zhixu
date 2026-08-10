import Graph from "graphology";
import forceAtlas2 from "graphology-layout-forceatlas2";
import {
  ArrowRight,
  BookOpenText,
  BoxSelect,
  GitBranch,
  LayoutList,
  Maximize2,
  Move,
  Network,
  Search,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Sigma from "sigma";
import { useEffect, useMemo, useRef, useState } from "react";
import type { NoteSummary } from "../types";

type PaperCategoryId = "adaptive" | "longtail" | "multidomain" | "semantic" | "decision" | "efficiency";

interface PaperCategory {
  id: PaperCategoryId;
  label: string;
  short: string;
  color: string;
}

interface PaperRelation {
  id: string;
  source: string;
  target: string;
  reasons: string[];
  weight: number;
}

const categories: PaperCategory[] = [
  { id: "adaptive", label: "自适应表示与容量", short: "Adapter Rank、Embedding 维度与容量分配", color: "#2f7d61" },
  { id: "longtail", label: "长尾与序列推荐", short: "长尾用户、序列行为与排序目标", color: "#3e6f9f" },
  { id: "multidomain", label: "多场景与 CTR", short: "跨域迁移、多任务学习与点击率预估", color: "#806b95" },
  { id: "semantic", label: "LLM 与语义增强", short: "语言模型生成表示与推荐语义", color: "#8a6b2f" },
  { id: "decision", label: "交互与决策学习", short: "强化学习、用户模拟与列表决策", color: "#a45143" },
  { id: "efficiency", label: "模型效率与多模态", short: "压缩、部署与多模态模型效率", color: "#4f7277" },
];

const conceptPatterns: Array<{ label: string; pattern: RegExp }> = [
  { label: "Adapter", pattern: /adapter|hamur|适配器/i },
  { label: "动态容量", pattern: /rank|dimension|capacity|维度|容量|autoemb/i },
  { label: "长尾推荐", pattern: /long[- ]?tail|长尾/i },
  { label: "序列推荐", pattern: /sequential|sequence|序列/i },
  { label: "多场景", pattern: /multi[- ]?domain|cross[- ]?domain|多场景|多域|跨域|hamur/i },
  { label: "CTR", pattern: /\bctr\b|click[- ]?through|点击率/i },
  { label: "LLM", pattern: /\bllm\b|language model|gpt|大语言模型/i },
  { label: "Embedding", pattern: /embedding|嵌入|表示学习/i },
  { label: "强化学习", pattern: /reinforcement|\brl\b|强化学习/i },
  { label: "列表推荐", pattern: /list[- ]?wise|列表/i },
  { label: "用户模拟", pattern: /user simulator|simulated user|用户模拟/i },
  { label: "多模态", pattern: /multimodal|multi[- ]?modal|多模态/i },
  { label: "模型压缩", pattern: /compression|quantization|pruning|distillation|压缩|量化|剪枝|蒸馏/i },
  { label: "计算效率", pattern: /efficiency|parameter count|latency|budget|效率|参数量|延迟|预算/i },
];

const statusLabels: Record<string, string> = {
  reading: "精读中",
  priority: "优先阅读",
  "priority-after-hamur": "核心之后",
  queued: "待读",
  later: "稍后",
  reference: "参考",
};

function paperText(note: NoteSummary) {
  return `${note.title} ${note.excerpt} ${note.tags.join(" ")} ${note.topics.join(" ")}`;
}

function relationText(note: NoteSummary) {
  return `${note.title} ${note.excerpt.slice(0, 210)} ${note.tags.join(" ")} ${note.topics.join(" ")}`;
}

function categoryFor(note: NoteSummary): PaperCategory {
  const title = note.title;
  if (/hamur|autoemb|adapter rank|embedding dimension/i.test(title)) return categories[0];
  if (/long[- ]?tail|sequential|sequence|长尾|序列/i.test(title)) return categories[1];
  if (/multi[- ]?domain|cross[- ]?domain|\bctr\b|多场景|多域|点击率/i.test(title)) return categories[2];
  if (/llmemb|language model.*recommend|语义增强/i.test(title)) return categories[3];
  if (/reinforcement|list[- ]?wise|user simulator|garlic|强化学习|用户模拟|列表推荐/i.test(title)) return categories[4];
  if (/multimodal|compression|quantization|多模态|压缩|量化/i.test(title)) return categories[5];
  const text = relationText(note);
  if (/reinforcement|user simulator|强化学习|用户模拟/i.test(text)) return categories[4];
  if (/\bllm\b|language model|大语言模型/i.test(text)) return categories[3];
  return categories[5];
}

function conceptsFor(note: NoteSummary) {
  const title = note.title.toLowerCase();
  if (title.includes("hamur")) return ["Adapter", "动态容量", "多场景", "计算效率"];
  if (title.includes("autoemb")) return ["Embedding", "动态容量", "计算效率"];
  if (title.includes("llm-esr")) return ["LLM", "长尾推荐", "序列推荐"];
  if (title.includes("llmemb")) return ["LLM", "Embedding", "长尾推荐"];
  if (title.includes("uni-ctr")) return ["LLM", "多场景", "CTR"];
  if (title.includes("user simulator")) return ["LLM", "用户模拟"];
  if (title.includes("garlic")) return ["LLM", "强化学习"];
  if (/list[- ]?wise/.test(title)) return ["强化学习", "列表推荐", "用户模拟"];
  if (/multimodal|compression/.test(title)) return ["多模态", "模型压缩", "计算效率"];
  const text = `${note.title} ${note.tags.join(" ")} ${note.topics.join(" ")}`;
  return conceptPatterns.filter((item) => item.pattern.test(text)).map((item) => item.label);
}

function roleFor(note: NoteSummary) {
  if (/HAMUR|AutoEmb/i.test(note.title)) return "核心方法";
  if (/LLM-ESR|LLMEmb/i.test(note.title)) return "重点延伸";
  if (/Uni-CTR|List-wise/i.test(note.title)) return "方法对照";
  return "方向扩展";
}

function graphLabelFor(note: NoteSummary) {
  if (/list[- ]?wise/i.test(note.title)) return "List-wise RL Recommendation";
  if (/large multimodal model compression/i.test(note.title)) return "Multimodal Compression";
  if (/llm-powered user simulator/i.test(note.title)) return "LLM User Simulator";
  return note.title.split(" - ")[0];
}

function buildRelations(papers: NoteSummary[]) {
  const relations: PaperRelation[] = [];
  for (let leftIndex = 0; leftIndex < papers.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < papers.length; rightIndex += 1) {
      const left = papers[leftIndex];
      const right = papers[rightIndex];
      const leftConcepts = conceptsFor(left);
      const rightConcepts = conceptsFor(right);
      const shared = leftConcepts.filter((concept) => rightConcepts.includes(concept));
      const sameCategory = categoryFor(left).id === categoryFor(right).id;
      const usefulShared = shared.filter((concept) => concept !== "LLM" || shared.length > 1);
      if (!usefulShared.length && !sameCategory) continue;
      const reasons = usefulShared.slice(0, 2);
      if (!reasons.length && sameCategory) reasons.push(categoryFor(left).label);
      relations.push({
        id: `${left.id}--${right.id}`,
        source: left.id,
        target: right.id,
        reasons,
        weight: Math.min(3, Math.max(1, reasons.length + (sameCategory ? 1 : 0))),
      });
    }
  }
  return relations;
}

function ResearchPaperGraph({ papers, focusId, onOpenNote }: { papers: NoteSummary[]; focusId: string; onOpenNote: (id: string) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<Sigma | null>(null);
  const [selectedId, setSelectedId] = useState(focusId);
  const relations = useMemo(() => buildRelations(papers), [papers]);
  const selected = papers.find((paper) => paper.id === selectedId) || null;
  const selectedRelations = selected ? relations.filter((relation) => relation.source === selected.id || relation.target === selected.id) : [];

  useEffect(() => {
    setSelectedId(focusId);
  }, [focusId]);

  useEffect(() => {
    if (!containerRef.current || !papers.length) return;
    rendererRef.current?.kill();
    const graph = new Graph({ type: "undirected", multi: false, allowSelfLoops: false });
    papers.forEach((paper, index) => {
      const category = categoryFor(paper);
      const categoryIndex = categories.findIndex((item) => item.id === category.id);
      const angle = (categoryIndex / categories.length) * Math.PI * 2;
      const offset = ((index % 3) - 1) * 1.8;
      graph.addNode(paper.id, {
        x: Math.cos(angle) * 8 + Math.sin(angle) * offset,
        y: Math.sin(angle) * 8 + Math.cos(angle) * offset,
        label: graphLabelFor(paper),
        size: roleFor(paper) === "核心方法" ? 10 : roleFor(paper) === "重点延伸" ? 8 : 6.5,
        color: category.color,
        paper,
      });
    });
    relations.forEach((relation) => {
      if (graph.hasNode(relation.source) && graph.hasNode(relation.target)) {
        graph.addUndirectedEdgeWithKey(relation.id, relation.source, relation.target, {
          size: 0.65 + relation.weight * 0.32,
          color: relation.weight >= 3 ? "#9ea8a0" : "#d2d6d2",
          relation,
        });
      }
    });
    if (graph.order > 1) {
      forceAtlas2.assign(graph, {
        iterations: 90,
        settings: { ...forceAtlas2.inferSettings(graph), gravity: 0.08, scalingRatio: 9, slowDown: 4 },
      });
    }

    let hoveredNode: string | null = null;
    let activeNode = selectedId || null;
    const renderer = new Sigma(graph, containerRef.current, {
      allowInvalidContainer: true,
      labelRenderedSizeThreshold: 0,
      labelDensity: 1.25,
      labelGridCellSize: 105,
      defaultEdgeColor: "#d2d6d2",
      minCameraRatio: 0.25,
      maxCameraRatio: 5,
      nodeReducer: (node, attributes) => {
        const next = { ...attributes };
        const reference = hoveredNode || activeNode;
        if (reference && node !== reference && !graph.areNeighbors(node, reference)) {
          next.color = "#d8dbd8";
          next.label = "";
        }
        if (node === hoveredNode || node === activeNode) {
          next.highlighted = true;
          next.forceLabel = true;
          next.size = Number(attributes.size) * 1.2;
          next.zIndex = 2;
        }
        return next;
      },
      edgeReducer: (edge, attributes) => {
        const next = { ...attributes };
        const reference = hoveredNode || activeNode;
        if (reference && !graph.extremities(edge).includes(reference)) next.hidden = true;
        else if (reference) {
          next.color = "#727873";
          next.size = Number(attributes.size) * 1.45;
        }
        return next;
      },
    });
    renderer.on("enterNode", ({ node }) => { hoveredNode = node; renderer.refresh(); });
    renderer.on("leaveNode", () => { hoveredNode = null; renderer.refresh(); });
    renderer.on("clickNode", ({ node }) => {
      activeNode = node;
      setSelectedId(node);
      renderer.refresh();
    });
    renderer.on("doubleClickNode", ({ node, event }) => {
      event.preventSigmaDefault();
      onOpenNote(node);
    });
    let draggedNode: string | null = null;
    renderer.on("downNode", ({ node, event }) => {
      draggedNode = node;
      graph.setNodeAttribute(node, "highlighted", true);
      event.preventSigmaDefault();
      renderer.getCamera().disable();
    });
    renderer.getMouseCaptor().on("mousemovebody", (event) => {
      if (!draggedNode) return;
      event.preventSigmaDefault();
      graph.mergeNodeAttributes(draggedNode, renderer.viewportToGraph(event));
      renderer.refresh({ partialGraph: { nodes: [draggedNode] }, skipIndexation: false });
    });
    renderer.getMouseCaptor().on("mouseup", () => {
      draggedNode = null;
      renderer.getCamera().enable();
    });
    rendererRef.current = renderer;
    return () => {
      renderer.kill();
      rendererRef.current = null;
    };
  }, [papers, relations, onOpenNote]);

  function zoom(multiplier: number) {
    const camera = rendererRef.current?.getCamera();
    if (camera) camera.animate({ ratio: camera.ratio * multiplier }, { duration: 180 });
  }

  return (
    <div ref={shellRef} className="paper-graph-shell">
      <div className="paper-graph-canvas-wrap">
        <div ref={containerRef} className="paper-graph-canvas" />
        <div className="paper-graph-tools">
          <button onClick={() => zoom(0.72)} title="放大"><ZoomIn size={16} /></button>
          <button onClick={() => zoom(1.38)} title="缩小"><ZoomOut size={16} /></button>
          <button onClick={() => rendererRef.current?.getCamera().animatedReset({ duration: 220 })} title="适合窗口"><BoxSelect size={16} /></button>
          <button onClick={() => shellRef.current?.requestFullscreen()} title="全屏"><Maximize2 size={16} /></button>
        </div>
        <div className="paper-graph-hint"><Move size={12} />拖动论文 · 双击阅读</div>
      </div>
      <aside className="paper-graph-inspector">
        {selected ? (
          <>
            <div className="paper-inspector-topline"><span style={{ background: categoryFor(selected).color }} />{categoryFor(selected).label}</div>
            <h3>{selected.title}</h3>
            <p>{selected.excerpt || "这篇论文暂时没有摘要。"}</p>
            <dl><div><dt>研究角色</dt><dd>{roleFor(selected)}</dd></div><div><dt>直接关系</dt><dd>{selectedRelations.length}</dd></div></dl>
            <button className="paper-open-button" onClick={() => onOpenNote(selected.id)}>阅读论文 <ArrowRight size={14} /></button>
            <div className="paper-related-list">
              <small>相关论文</small>
              {selectedRelations.slice(0, 5).map((relation) => {
                const relatedId = relation.source === selected.id ? relation.target : relation.source;
                const related = papers.find((paper) => paper.id === relatedId);
                if (!related) return null;
                return <button key={relation.id} onClick={() => setSelectedId(related.id)}><span>{related.title}</span><em>{relation.reasons.join(" · ")}</em></button>;
              })}
            </div>
          </>
        ) : (
          <div className="paper-graph-empty"><Network size={22} /><strong>选择一篇论文</strong><span>查看它在研究脉络中的位置</span></div>
        )}
      </aside>
    </div>
  );
}

export function ResearchPapers({ papers, onOpenNote }: { papers: NoteSummary[]; onOpenNote: (id: string) => void }) {
  const [mode, setMode] = useState<"catalog" | "graph">("catalog");
  const [category, setCategory] = useState<PaperCategoryId | "all">("all");
  const [query, setQuery] = useState("");
  const [graphFocusId, setGraphFocusId] = useState(papers[0]?.id || "");
  const relations = useMemo(() => buildRelations(papers), [papers]);
  const counts = useMemo(() => Object.fromEntries(categories.map((item) => [item.id, papers.filter((paper) => categoryFor(paper).id === item.id).length])), [papers]);
  const filtered = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return papers.filter((paper) => (category === "all" || categoryFor(paper).id === category) && (!normalized || paperText(paper).toLowerCase().includes(normalized)));
  }, [papers, category, query]);

  return (
    <section className="research-papers">
      <div className="paper-workbench-header">
        <div>
          <p className="eyebrow">PAPER WORKBENCH</p>
          <h2>论文脉络</h2>
          <p>按研究问题整理文献，并查看方法之间的连接。</p>
        </div>
        <div className="paper-summary">
          <span><strong>{papers.length}</strong> 篇论文</span>
          <i />
          <span><strong>{categories.filter((item) => counts[item.id]).length}</strong> 个方向</span>
          <i />
          <span><strong>{relations.length}</strong> 条关系</span>
        </div>
      </div>

      <div className="paper-toolbar">
        <div className="paper-view-toggle" aria-label="论文展示方式">
          <button className={mode === "catalog" ? "is-active" : ""} onClick={() => setMode("catalog")}><LayoutList size={15} />分类</button>
          <button className={mode === "graph" ? "is-active" : ""} onClick={() => { setGraphFocusId(""); setMode("graph"); }}><GitBranch size={15} />关系</button>
        </div>
        {mode === "catalog" && <label className="paper-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索论文、方法或研究问题" /></label>}
      </div>

      {mode === "graph" ? (
        <ResearchPaperGraph papers={papers} focusId={graphFocusId} onOpenNote={onOpenNote} />
      ) : (
        <div className="paper-catalog-layout">
          <aside className="paper-category-rail">
            <button className={category === "all" ? "is-active" : ""} onClick={() => setCategory("all")}><span>全部论文</span><em>{papers.length}</em></button>
            {categories.map((item) => counts[item.id] ? (
              <button key={item.id} className={category === item.id ? "is-active" : ""} onClick={() => setCategory(item.id)}>
                <i style={{ background: item.color }} />
                <span><strong>{item.label}</strong><small>{item.short}</small></span>
                <em>{counts[item.id]}</em>
              </button>
            ) : null)}
          </aside>
          <div className="paper-catalog">
            {filtered.map((paper) => {
              const paperCategory = categoryFor(paper);
              const concepts = conceptsFor(paper).slice(0, 4);
              const relationCount = relations.filter((relation) => relation.source === paper.id || relation.target === paper.id).length;
              return (
                <article key={paper.id} className="paper-row">
                  <span className="paper-category-line" style={{ background: paperCategory.color }} />
                  <button className="paper-main" onClick={() => onOpenNote(paper.id)}>
                    <span className="paper-row-meta"><em>{paperCategory.label}</em><i>{roleFor(paper)}</i></span>
                    <strong>{paper.title}</strong>
                    <p>{paper.excerpt || "这篇论文暂时没有摘要。"}</p>
                    <span className="paper-concepts">{concepts.map((concept) => <i key={concept}>{concept}</i>)}</span>
                  </button>
                  <div className="paper-row-side">
                    <span className={`paper-status status-${paper.status || "unset"}`}>{statusLabels[paper.status] || "未安排"}</span>
                    <button onClick={() => { setGraphFocusId(paper.id); setMode("graph"); }}><GitBranch size={13} />{relationCount} 条关系</button>
                    <button className="paper-row-open" onClick={() => onOpenNote(paper.id)} title="阅读论文"><BookOpenText size={15} /></button>
                  </div>
                </article>
              );
            })}
            {!filtered.length && <div className="research-empty">没有符合当前分类或搜索条件的论文。</div>}
          </div>
        </div>
      )}
    </section>
  );
}
