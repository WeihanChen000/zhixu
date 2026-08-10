import { ArrowRight, BookMarked, ChevronDown, ChevronUp, FileCheck2, LoaderCircle, Search, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { contentKindLabel } from "../taxonomy";
import type { Mastery, MasteryEvidence, MasteryEvidenceType, NoteSummary } from "../types";

interface KnowledgeIndexProps {
  notes: NoteSummary[];
  onOpenNote: (id: string, sequence?: string[]) => void;
  onUpdateMastery: (id: string, mastery: Mastery, evidence?: MasteryEvidence[], reviewAt?: string) => Promise<void>;
}

function compareLearningOrder(left: NoteSummary, right: NoteSummary) {
  if (left.collection === "ai-agent-book" && right.collection !== "ai-agent-book") return -1;
  if (right.collection === "ai-agent-book" && left.collection !== "ai-agent-book") return 1;
  const bookRank = (note: NoteSummary) => {
    if (note.collection !== "ai-agent-book") return Number.POSITIVE_INFINITY;
    const name = note.id.split("/").pop()?.toLowerCase() || "";
    if (name === "introduction") return 0;
    const chapter = name.match(/^chapter(\d+)$/)?.[1];
    if (chapter) return Number(chapter);
    if (name === "afterword") return 90;
    if (name === "reference-answers") return 91;
    return 99;
  };
  const rankDifference = bookRank(left) - bookRank(right);
  if (Number.isFinite(rankDifference) && rankDifference !== 0) return rankDifference;
  return left.id.localeCompare(right.id, "zh-CN", { numeric: true });
}

const domains = [
  { id: "all", label: "全部知识" },
  { id: "agent", label: "AI Agent" },
  { id: "llm", label: "LLM 与 Transformer" },
  { id: "recommendation", label: "推荐系统" },
  { id: "ml", label: "机器学习与深度学习" },
  { id: "foundation", label: "数学与计算机基础" },
  { id: "engineering", label: "工程与工具" },
  { id: "research", label: "研究项目" },
  { id: "course", label: "课程与路线" },
  { id: "language", label: "语言学习" },
  { id: "english", label: "英语", parent: "language" },
  { id: "cantonese", label: "粤语", parent: "language" },
  { id: "other", label: "其他知识" },
] as const;

type DomainId = typeof domains[number]["id"];
type LeafDomainId = Exclude<DomainId, "all" | "language">;
type MasteryFilter = "all" | Mastery;

function searchableText(note: NoteSummary) {
  return `${note.title} ${note.id} ${note.type} ${note.tags.join(" ")} ${note.topics.join(" ")} ${note.headings.map((heading) => heading.text).join(" ")}`.toLowerCase();
}

function classificationText(note: NoteSummary) {
  return `${note.title} ${note.id} ${note.path} ${note.type} ${note.tags.join(" ")} ${note.topics.join(" ")} ${note.project} ${note.course}`.toLowerCase();
}

function matchesQuery(note: NoteSummary, query: string) {
  const text = searchableText(note);
  const normalized = query.trim().toLowerCase();
  const aliases: Record<string, string[]> = {
    "长尾推荐": ["长尾推荐", "长尾", "long-tail", "long tail"],
    "智能体": ["智能体", "ai agent", "agentic"],
    "知识库": ["知识库", "knowledge base", "rag"],
  };
  return (aliases[normalized] || [normalized]).some((term) => text.includes(term));
}

function noteDomain(note: NoteSummary): LeafDomainId {
  const text = classificationText(note);
  if (/language-learning|usagi-language-pet|语言学习/.test(text)) {
    if (/cantonese|粤语/.test(text)) return "cantonese";
    if (/english|英语/.test(text)) return "english";
  }
  if (note.collection === "ai-agent-book" || /\bagent\b|agentic|智能体|上下文工程|harness|react 循环/.test(text)) return "agent";
  if (/recommend|推荐系统|ctr|hamur|autoemb|llmemb|long.tail|长尾|多域/.test(text)) return "recommendation";
  if (/git|python 工程|部署|mlops|测试|debug|工具|mcp|代码生成|coding/.test(text)) return "engineering";
  if (/线性代数|微积分|概率|统计|数据结构|操作系统|计算机网络|python 语言核心|监督学习算法|无监督学习/.test(text)) return "foundation";
  if (/course|roadmap|课程|专业课|发展规划|路线|学习计划|能力矩阵|self.study|16.week|ra.preparation/.test(text)) return "course";
  if (/llm|transformer|大模型|语言模型|prompt|token|kv cache|rag|embedding|nlp/.test(text)) return "llm";
  if (/machine learning|deep learning|机器学习|深度学习|pytorch|神经网络|优化方法|cnn|计算机视觉/.test(text)) return "ml";
  if (note.layer === "C" || /research|experiment|paper|论文|实验|tailrank/.test(text)) return "research";
  return "other";
}

function matchesDomain(note: NoteSummary, domain: DomainId) {
  const resolved = noteDomain(note);
  if (domain === "all") return true;
  if (domain === "language") return resolved === "english" || resolved === "cantonese";
  return resolved === domain;
}

function knowledgePoints(note: NoteSummary) {
  return note.headings.filter((heading) => heading.level > 1 && !/^(本章小结|思考题|参考文献|使用方式)$/.test(heading.text));
}

function knowledgePointLabel(text: string) {
  return text
    .replace(/\s*[｜|·]\s*🔴?\s*必须掌握\s*$/u, "")
    .replace(/^🔴\s*必须掌握\s*[：:]?\s*/u, "")
    .trim();
}

const learningStates: Array<{ id: Mastery; label: string }> = [
  { id: "unlearned", label: "未学习" },
  { id: "learning", label: "学习中" },
  { id: "review", label: "待复习" },
  { id: "mastered", label: "已掌握" },
];

function isLearningArticle(note: NoteSummary) {
  const normalized = `${note.id}/${note.title}`.replace(/\\/g, "/");
  const basename = note.id.split("/").pop() || "";
  if (!(note.layer === "B" || note.layer === "C" || note.collection === "ai-agent-book")) return false;
  if (note.layer === "D" || /^90-System\//i.test(normalized)) return false;
  if (/\b(template|mastery-record|annotation|system|metadata)\b/i.test(note.type)) return false;
  if (/(^|\/)(templates?|模板|保护区)(\/|$)/i.test(normalized)) return false;
  if (/^(index|readme|home|contents?|目录|索引|导航)$/i.test(basename.trim())) return false;
  if (/\{\{[^}]+\}\}/.test(normalized)) return false;
  return true;
}

export function KnowledgeIndex({ notes, onOpenNote, onUpdateMastery }: KnowledgeIndexProps) {
  const [domain, setDomain] = useState<DomainId>(() => {
    const saved = window.localStorage.getItem("zhixu:index-domain") as DomainId | null;
    if (saved && domains.some((item) => item.id === saved)) return saved;
    return notes.some((note) => isLearningArticle(note) && noteDomain(note) === "agent") ? "agent" : (domains.find((item) => item.id !== "all" && item.id !== "language" && notes.some((note) => isLearningArticle(note) && noteDomain(note) === item.id))?.id || "all");
  });
  const [masteryFilter, setMasteryFilter] = useState<MasteryFilter>("all");
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [routeExpanded, setRouteExpanded] = useState(false);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [evidenceDrafts, setEvidenceDrafts] = useState<Record<string, { type: MasteryEvidenceType; value: string }>>({});

  useEffect(() => {
    window.localStorage.setItem("zhixu:index-domain", domain);
  }, [domain]);

  const indexedNotes = useMemo(() => notes.filter(isLearningArticle), [notes]);
  const masteredCount = useMemo(() => indexedNotes.filter((note) => note.mastery === "mastered").length, [indexedNotes]);
  const domainCounts = useMemo(() => {
    const counts = new Map<DomainId, number>([["all", indexedNotes.length]]);
    indexedNotes.forEach((note) => {
      const resolved = noteDomain(note);
      counts.set(resolved, (counts.get(resolved) || 0) + 1);
      if (resolved === "english" || resolved === "cantonese") {
        counts.set("language", (counts.get("language") || 0) + 1);
      }
    });
    return counts;
  }, [indexedNotes]);
  const totalPoints = useMemo(() => indexedNotes.reduce((sum, note) => sum + knowledgePoints(note).length, 0), [indexedNotes]);
  const learningPath = useMemo(() => indexedNotes
    .filter((note) => matchesDomain(note, domain))
    .sort(compareLearningOrder), [indexedNotes, domain]);
  const learningSequence = useMemo(() => learningPath.map((note) => note.id), [learningPath]);
  const activeLearningIndex = learningPath.findIndex((note) => note.mastery === "learning");
  const firstIncompleteIndex = learningPath.findIndex((note) => note.mastery !== "mastered");
  const continueIndex = activeLearningIndex >= 0 ? activeLearningIndex : Math.max(0, firstIncompleteIndex);
  const continueNote = learningPath[continueIndex];
  const nextNote = continueIndex >= 0 ? learningPath[continueIndex + 1] : undefined;

  const grouped = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const visible = indexedNotes.filter((note) => {
      if (!normalizedQuery && !matchesDomain(note, domain)) return false;
      if (masteryFilter !== "all" && note.mastery !== masteryFilter) return false;
      return !normalizedQuery || matchesQuery(note, normalizedQuery);
    });
    return domains.filter((item) => item.id !== "all" && item.id !== "language").map((item) => ({
      ...item,
      notes: visible.filter((note) => noteDomain(note) === item.id).sort(compareLearningOrder),
    })).filter((group) => group.notes.length);
  }, [indexedNotes, domain, masteryFilter, query]);

  function toggleExpanded(id: string) {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id); else next.add(id);
    setExpanded(next);
  }

  async function updateMastery(note: NoteSummary, mastery: Mastery, evidence = note.masteryEvidence) {
    if (pending.has(note.id)) return;
    setError("");
    setPending((current) => new Set(current).add(note.id));
    try {
      await onUpdateMastery(note.id, mastery, evidence, note.reviewAt);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "掌握状态保存失败");
    } finally {
      setPending((current) => {
        const next = new Set(current);
        next.delete(note.id);
        return next;
      });
    }
  }

  async function addEvidence(note: NoteSummary) {
    const draft = evidenceDrafts[note.id] || { type: "summary" as const, value: "" };
    if (!draft.value.trim()) return;
    const looksLikeNoteId = notes.some((candidate) => candidate.id === draft.value.trim());
    const evidence: MasteryEvidence = { type: draft.type, ...(looksLikeNoteId ? { noteId: draft.value.trim() } : { label: draft.value.trim() }) };
    await updateMastery(note, "mastered", [...note.masteryEvidence, evidence]);
    setEvidenceDrafts((current) => ({ ...current, [note.id]: { ...draft, value: "" } }));
  }

  return (
    <div className="knowledge-index-page page-scroll density-compact">
      <header className="index-header">
        <div><p className="eyebrow">KNOWLEDGE CATALOG</p><h1>知识索引</h1><p>按领域查看知识点，点击标题或知识点直接进入原文。</p></div>
        <div className="index-totals"><span><strong>{indexedNotes.length}</strong> 篇文章</span><i /><span><strong>{masteredCount}</strong> 已掌握</span><i /><span><strong>{totalPoints}</strong> 个知识点</span></div>
      </header>
      <div className="index-controls">
        <div className="index-search"><Search size={16} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索知识点，例如 RAG、KV Cache、长尾推荐" />{query && <button onClick={() => setQuery("")} title="清空搜索"><X size={15} /></button>}</div>
        <div className="mastery-filter" role="group" aria-label="按掌握状态筛选">
          {([
            { id: "all", label: "全部", count: indexedNotes.length },
            ...learningStates.map((state) => ({ ...state, count: indexedNotes.filter((note) => note.mastery === state.id).length })),
          ] as const).map((item) => <button key={item.id} aria-pressed={masteryFilter === item.id} className={masteryFilter === item.id ? "is-active" : ""} onClick={() => setMasteryFilter(item.id)}><span>{item.label}</span><em>{item.count}</em></button>)}
        </div>
      </div>
      {error && <p className="mastery-error" role="alert">{error}</p>}
      {!!learningPath.length && (
        <section className="learning-order" aria-labelledby="learning-order-title">
          <header>
            <div><p className="eyebrow">LEARNING PATH</p><h2 id="learning-order-title">当前学习路线</h2><p>{learningPath.length} 篇 · 按顺序阅读</p></div>
            <button className="learning-route-toggle" aria-expanded={routeExpanded} onClick={() => setRouteExpanded((value) => !value)}>{routeExpanded ? "收起完整路线" : "查看完整路线"}{routeExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
          </header>
          <div className="learning-route-summary">
            {continueNote && <button className="learning-order-continue" onClick={() => onOpenNote(continueNote.id, learningSequence)}><span><small>{continueNote.mastery === "learning" ? "继续学习" : "从这里开始"}</small><strong>{continueNote.title}</strong></span><ArrowRight size={15} /></button>}
            <div className="learning-route-position"><small>当前文章</small><strong>{continueNote?.title || "尚未开始"}</strong><span>{String(continueIndex + 1).padStart(2, "0")} / {String(learningPath.length).padStart(2, "0")}</span></div>
            <button className="learning-route-next" disabled={!nextNote} onClick={() => nextNote && onOpenNote(nextNote.id, learningSequence)}><span><small>下一篇</small><strong>{nextNote?.title || "已到路线末尾"}</strong></span><ArrowRight size={14} /></button>
          </div>
          {routeExpanded && <ol className="learning-order-list">
              {learningPath.map((note, index) => (
                <li key={note.id}>
                  <button onClick={() => onOpenNote(note.id, learningSequence)}>
                    <span className="learning-order-number">{String(index + 1).padStart(2, "0")}</span>
                    <span><strong>{note.title}</strong><small>{note.topics.slice(0, 2).join(" · ") || contentKindLabel(note)}</small></span>
                    <em className={`learning-order-state state-${note.mastery}`}>{learningStates.find((state) => state.id === note.mastery)?.label}</em>
                    <ArrowRight size={13} />
                  </button>
                </li>
              ))}
            </ol>}
        </section>
      )}
      <div className="index-layout">
        <aside className="index-rail">
          <small>知识领域</small>
          {domains.map((item) => <button key={item.id} data-domain-id={item.id} aria-pressed={domain === item.id} className={`${domain === item.id ? "is-active" : ""} ${"parent" in item ? "is-child" : ""}`.trim()} onClick={() => setDomain(item.id)}><span>{item.label}</span><em>{domainCounts.get(item.id) || 0}</em></button>)}
          <div className="index-source-mark"><BookMarked size={14} /><span><strong>AI Agent Book</strong><small>已导入 13 章中文正文</small></span></div>
        </aside>
        <main className="index-catalog">
          {grouped.map((group) => (
            <section className="index-domain" data-domain-id={group.id} key={group.id}>
              <header><div><span className="domain-tick" /><h2>{group.label}</h2></div><span>{group.notes.length} 篇</span></header>
              <div className="index-entries">
                {group.notes.map((note) => {
                  const points = knowledgePoints(note);
                  const isExpanded = expanded.has(note.id);
                  const visiblePoints = isExpanded ? points : points.slice(0, 3);
                  const isMastered = note.mastery === "mastered";
                  const isPending = pending.has(note.id);
                  return (
                    <article className={`index-entry ${isMastered ? "is-mastered" : ""}`} key={note.id}>
                      <button className="index-entry-title" onClick={() => onOpenNote(note.id, learningSequence)}>
                        <span className={`file-layer layer-${note.layer}`} />
                        <span><strong>{note.title}</strong><small>{note.collection === "ai-agent-book" ? "深入理解 AI Agent" : note.topics.slice(0, 3).join(" · ") || contentKindLabel(note)}</small></span>
                        <ArrowRight size={14} />
                      </button>
                      {!!points.length && <div className="index-points">{visiblePoints.map((point, index) => <button key={`${point.text}-${index}`} onClick={() => onOpenNote(note.id, learningSequence)}>{knowledgePointLabel(point.text)}</button>)}</div>}
                      <div className={`index-progress state-${note.mastery} ${isPending ? "is-pending" : ""}`}>
                        {isPending && <LoaderCircle className="mastery-spinner" size={13} />}
                        <select value={note.mastery} disabled={isPending} onChange={(event) => updateMastery(note, event.target.value as Mastery)} aria-label={`${note.title}的学习状态`}>
                          {learningStates.map((state) => <option key={state.id} value={state.id}>{state.label}</option>)}
                        </select>
                      </div>
                      {points.length > 3 && <button className="index-expand" onClick={() => toggleExpanded(note.id)}>{isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}{isExpanded ? "收起知识点" : `其余 ${points.length - 3} 项`}</button>}
                      {isMastered && (
                        <details className="mastery-evidence">
                          <summary><FileCheck2 size={13} />{note.masteryEvidence.length ? `${note.masteryEvidence.length} 条掌握证据` : "添加掌握证据"}</summary>
                          {!!note.masteryEvidence.length && <div className="evidence-list">{note.masteryEvidence.map((item, index) => <span key={`${item.type}-${index}`}>{item.type === "summary" ? "总结" : item.type === "exercise" ? "练习" : "复现"} · {item.label || item.noteId}</span>)}</div>}
                          <div className="evidence-editor">
                            <select value={evidenceDrafts[note.id]?.type || "summary"} onChange={(event) => setEvidenceDrafts((current) => ({ ...current, [note.id]: { type: event.target.value as MasteryEvidenceType, value: current[note.id]?.value || "" } }))}><option value="summary">总结</option><option value="exercise">练习</option><option value="reproduction">复现</option></select>
                            <input value={evidenceDrafts[note.id]?.value || ""} onChange={(event) => setEvidenceDrafts((current) => ({ ...current, [note.id]: { type: current[note.id]?.type || "summary", value: event.target.value } }))} placeholder="笔记 ID 或简短说明" />
                            <button disabled={isPending || !evidenceDrafts[note.id]?.value.trim()} onClick={() => addEvidence(note)}>保存</button>
                          </div>
                        </details>
                      )}
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
          {!grouped.length && <div className="index-empty"><Search size={22} /><strong>没有找到相关知识</strong><span>换一个关键词或选择“全部知识”。</span></div>}
        </main>
      </div>
    </div>
  );
}
