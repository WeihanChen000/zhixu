import { AlertTriangle, Archive, BookOpenText, Clock3, FileQuestion, Highlighter, MessageSquareText, RefreshCw, Search, X } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useMemo, useState } from "react";
import { api } from "../api";
import { contentKind, contentKinds, noteProject, type ContentKind } from "../taxonomy";
import type { Annotation, Mastery, MasteryEvidence, NoteResponse, NoteSummary } from "../types";
import { AnnotationReader } from "./AnnotationReader";

interface LibraryProps {
  notes: NoteSummary[];
  initialId?: string;
  initialLayer?: string;
  readingSequence?: string[];
  resumeRequest?: { id: string; nonce: number } | null;
  backLabel?: string;
  onOpenByTarget: (target: string) => void;
  onExitReader: () => void;
  onUpdateMastery: (id: string, mastery: Mastery, evidence?: MasteryEvidence[], reviewAt?: string) => Promise<void>;
}

type Collection = ContentKind | "all" | "recent" | "highlighted" | "commented" | "unclassified" | "archived";

const noteDetailCache = new Map<string, { modifiedAt: number; detail: NoteResponse }>();
const noteDateFormatter = new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit" });

function rememberNote(detail: NoteResponse, modifiedAt: number) {
  noteDetailCache.delete(detail.note.id);
  noteDetailCache.set(detail.note.id, { detail, modifiedAt });
  while (noteDetailCache.size > 24) noteDetailCache.delete(noteDetailCache.keys().next().value as string);
}

const smartCollections: Array<{ id: Collection; label: string; icon: typeof Clock3 }> = [
  { id: "recent", label: "最近阅读", icon: Clock3 },
  { id: "highlighted", label: "已高亮", icon: Highlighter },
  { id: "commented", label: "有批注", icon: MessageSquareText },
  { id: "unclassified", label: "未分类", icon: FileQuestion },
  { id: "archived", label: "已归档", icon: Archive },
];

export function Library({ notes, initialId = "", initialLayer = "all", readingSequence = [], resumeRequest = null, backLabel = "返回笔记列表", onOpenByTarget, onExitReader, onUpdateMastery }: LibraryProps) {
  const [query, setQuery] = useState("");
  const [collection, setCollection] = useState<Collection>(initialLayer === "A" ? "materials" : "all");
  const [project, setProject] = useState("all");
  const [status, setStatus] = useState("all");
  const [selectedId, setSelectedId] = useState(initialId);
  const [detail, setDetail] = useState<NoteResponse | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [retryVersion, setRetryVersion] = useState(0);
  const [visibleLimit, setVisibleLimit] = useState(120);
  const [focusMode, setFocusMode] = useState(false);
  const deferredQuery = useDeferredValue(query);

  useEffect(() => { if (initialId) setSelectedId(initialId); }, [initialId]);

  const loadAnnotations = useCallback(() => {
    api.annotations().then((result) => setAnnotations(result.annotations)).catch(() => setAnnotations([]));
  }, []);
  useEffect(loadAnnotations, [loadAnnotations]);

  const annotationMap = useMemo(() => {
    const map = new Map<string, Annotation[]>();
    annotations.forEach((annotation) => map.set(annotation.sourceId, [...(map.get(annotation.sourceId) || []), annotation]));
    return map;
  }, [annotations]);

  const projects = useMemo(() => [...new Set(notes.map(noteProject).filter(Boolean))].sort(), [notes]);
  const statuses = useMemo(() => [...new Set(notes.map((note) => note.status).filter(Boolean))].sort(), [notes]);
  const kindCounts = useMemo(() => {
    const counts = new Map<ContentKind, number>();
    notes.forEach((note) => {
      const kind = contentKind(note);
      counts.set(kind, (counts.get(kind) || 0) + 1);
    });
    return counts;
  }, [notes]);

  const filtered = useMemo(() => {
    const value = deferredQuery.trim().toLowerCase();
    const recentBoundary = Date.now() - 14 * 24 * 60 * 60 * 1000;
    return notes.filter((note) => {
      const noteAnnotations = annotationMap.get(note.id) || [];
      if (collection === "recent" && note.modifiedAt < recentBoundary) return false;
      if (collection === "highlighted" && !noteAnnotations.length) return false;
      if (collection === "commented" && !noteAnnotations.some((annotation) => annotation.comment)) return false;
      if (collection === "unclassified" && !(note.type === "note" && !note.tags.length && !note.topics.length)) return false;
      if (collection === "archived" && note.status !== "archived" && note.type !== "archive") return false;
      if (!smartCollections.some((item) => item.id === collection) && collection !== "all" && contentKind(note) !== collection) return false;
      if (project !== "all" && noteProject(note) !== project) return false;
      if (status !== "all" && note.status !== status) return false;
      return !value || `${note.title} ${note.id} ${note.tags.join(" ")} ${note.topics.join(" ")} ${note.excerpt}`.toLowerCase().includes(value);
    });
  }, [notes, deferredQuery, collection, project, status, annotationMap]);

  const currentNote = useMemo(() => notes.find((note) => note.id === selectedId), [notes, selectedId]);
  const visibleNotes = useMemo(() => filtered.slice(0, visibleLimit), [filtered, visibleLimit]);
  const sequenceNotes = useMemo(() => {
    const configured = readingSequence.map((id) => notes.find((note) => note.id === id)).filter((note): note is NoteSummary => Boolean(note));
    return configured.some((note) => note.id === selectedId) ? configured : filtered;
  }, [readingSequence, notes, filtered, selectedId]);

  useEffect(() => {
    setVisibleLimit(120);
  }, [deferredQuery, collection, project, status]);

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setLoading(false);
      setLoadError("");
      return;
    }
    const controller = new AbortController();
    const modifiedAt = currentNote?.modifiedAt || 0;
    const cached = noteDetailCache.get(selectedId);
    if (cached?.modifiedAt === modifiedAt) {
      setDetail(cached.detail);
      setLoading(false);
      setLoadError("");
      return () => controller.abort();
    }
    setLoading(true);
    setLoadError("");
    setDetail(null);
    api.note(selectedId, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        rememberNote(result, modifiedAt);
        setDetail(result);
      })
      .catch((reason) => {
        if (!controller.signal.aborted) setLoadError(reason instanceof Error ? reason.message : "笔记读取失败");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [selectedId, retryVersion, currentNote?.modifiedAt]);

  function resolveTarget(target: string) {
    const normalized = target.replace(/\.md$/i, "");
    const match = notes.find((note) => note.id === normalized) || notes.find((note) => note.id.endsWith(`/${normalized}`));
    if (match) setSelectedId(match.id);
    else onOpenByTarget(target);
  }

  const currentLabel = [...contentKinds, ...smartCollections].find((item) => item.id === collection)?.label || "全部笔记";
  const isReading = Boolean(selectedId || detail || loading || loadError);
  const closeReader = () => {
    setFocusMode(false);
    setLoadError("");
    setDetail(null);
    setSelectedId("");
    onExitReader();
  };

  return (
    <div className={`library-page ${isReading ? "is-reading" : ""}`}>
      {!isReading && <aside className="library-nav">
        <div className="library-nav-title"><BookOpenText size={15} /><strong>笔记中心</strong></div>
        <div className="library-nav-group">
          <small>内容类型</small>
          {contentKinds.map((item) => (
            <button key={item.id} className={collection === item.id ? "is-active" : ""} onClick={() => setCollection(item.id)}>
              <span>{item.label}</span><em>{item.id === "all" ? notes.length : kindCounts.get(item.id) || 0}</em>
            </button>
          ))}
        </div>
        <div className="library-nav-group">
          <small>智能集合</small>
          {smartCollections.map(({ id, label, icon: Icon }) => {
            const count = id === "highlighted" ? annotationMap.size : id === "commented" ? [...annotationMap.values()].filter((items) => items.some((item) => item.comment)).length : undefined;
            return <button key={id} className={collection === id ? "is-active" : ""} onClick={() => setCollection(id)}><Icon size={13} /><span>{label}</span>{count !== undefined && <em>{count}</em>}</button>;
          })}
        </div>
      </aside>}

      {!isReading && <aside className="note-browser">
        <header className="browser-header"><div><p className="eyebrow">LIBRARY</p><h1>{currentLabel}</h1></div><span>{filtered.length}</span></header>
        <div className="library-search"><Search size={15} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="搜索标题、内容或标签" />{query && <button onClick={() => setQuery("")}><X size={14} /></button>}</div>
        <div className="library-filters">
          <select value={project} onChange={(event) => setProject(event.target.value)} aria-label="按项目筛选"><option value="all">全部项目</option>{projects.map((value) => <option key={value}>{value}</option>)}</select>
          <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label="按状态筛选"><option value="all">全部状态</option>{statuses.map((value) => <option key={value}>{value}</option>)}</select>
        </div>
        <div className="note-list">
          {visibleNotes.map((note) => {
            const annotationCount = annotationMap.get(note.id)?.length || 0;
            return (
              <button key={note.id} className={selectedId === note.id ? "is-active" : ""} onClick={() => setSelectedId(note.id)}>
                <span className={`file-layer layer-${note.layer}`} />
                <span><strong>{note.title}</strong><small>{noteProject(note) || note.topics.slice(0, 2).join(" · ") || note.excerpt || note.id}</small></span>
                <span className="note-list-meta">{annotationCount > 0 && <em><Highlighter size={10} />{annotationCount}</em>}<time>{noteDateFormatter.format(note.modifiedAt)}</time></span>
              </button>
            );
          })}
          {visibleNotes.length < filtered.length && <button className="note-list-more" onClick={() => setVisibleLimit((value) => value + 120)}>继续加载 {Math.min(120, filtered.length - visibleNotes.length)} 篇</button>}
          {!filtered.length && <div className="empty-list"><FileQuestion size={20} /><strong>这个集合还是空的</strong><span>调整筛选条件或先收集一条资料。</span></div>}
        </div>
      </aside>}

      {loading && <main className={`note-reader ${focusMode ? "is-focus-mode" : ""}`}><div className="reader-state"><span className="spinner" />读取笔记</div></main>}
      {!loading && loadError && <main className="note-reader"><div className="reader-state reader-error"><AlertTriangle size={24} /><strong>笔记暂时没有打开</strong><span>{loadError}</span><div><button onClick={() => setRetryVersion((value) => value + 1)}><RefreshCw size={14} />重新加载</button><button onClick={closeReader}>返回资料库</button></div></div></main>}
      {!loading && detail && (
        <AnnotationReader
          detail={detail}
          annotations={annotations}
          onAnnotationsChange={loadAnnotations}
          onOpenNote={resolveTarget}
          onSelectNote={setSelectedId}
          note={currentNote || detail.note}
          sequence={sequenceNotes}
          resumeKey={resumeRequest?.id === detail.note.id ? resumeRequest.nonce : 0}
          backLabel={backLabel}
          focusMode={focusMode}
          onFocusModeChange={setFocusMode}
          onUpdateMastery={onUpdateMastery}
          onBack={closeReader}
        />
      )}
      {!loading && !detail && !loadError && <main className={`note-reader ${focusMode ? "is-focus-mode" : ""}`}><div className="reader-state"><BookOpenText size={24} /><strong>选择一篇笔记开始阅读</strong><span>选中文字即可高亮或批注</span></div></main>}
    </div>
  );
}
