import { ArrowLeft, Bot, Check, ChevronLeft, ChevronRight, ExternalLink, Highlighter, Link2, LoaderCircle, Maximize2, MessageSquareText, Minimize2, Minus, Pencil, Plus, Quote, RefreshCw, Send, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { api } from "../api";
import { readReadingProgress, writeReadingProgress } from "../readingProgress";
import { contentKindLabel, noteProject } from "../taxonomy";
import type { Annotation, AnnotationColor, Mastery, MasteryEvidence, NoteResponse, NoteSummary } from "../types";
import { MarkdownView } from "./MarkdownView";

const colors: Array<{ id: AnnotationColor; label: string }> = [
  { id: "yellow", label: "重要" },
  { id: "green", label: "已理解" },
  { id: "blue", label: "待学习" },
  { id: "red", label: "疑问" },
];

interface DraftSelection {
  exact: string;
  prefix: string;
  suffix: string;
  heading: string;
  top: number;
  left: number;
}

interface AiReference {
  exact: string;
  context: string;
  heading: string;
}

interface AiEntry {
  id: string;
  role: "user" | "assistant";
  content: string;
  summary?: string;
  error?: boolean;
}

interface AnnotationReaderProps {
  detail: NoteResponse;
  annotations: Annotation[];
  onAnnotationsChange: () => void;
  onOpenNote: (target: string) => void;
  onSelectNote: (id: string) => void;
  note: NoteSummary;
  sequence: NoteSummary[];
  resumeKey?: number;
  backLabel: string;
  focusMode: boolean;
  onFocusModeChange: (value: boolean) => void;
  onUpdateMastery: (id: string, mastery: Mastery, evidence?: MasteryEvidence[], reviewAt?: string) => Promise<void>;
  onBack: () => void;
}

const masteryStates: Array<{ id: Mastery; label: string }> = [
  { id: "unlearned", label: "未学习" },
  { id: "learning", label: "学习中" },
  { id: "review", label: "待复习" },
  { id: "mastered", label: "已掌握" },
];

function nearestHeading(node: Node, root: HTMLElement) {
  let element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement;
  while (element && element !== root && !element.matches("h1,h2,h3,h4,h5,h6")) element = element.previousElementSibling;
  if (element?.matches("h1,h2,h3,h4,h5,h6")) return element.textContent?.trim() || "";
  const headings = [...root.querySelectorAll("h1,h2,h3,h4,h5,h6")];
  return headings.reverse().find((heading) => heading.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING)?.textContent?.trim() || "";
}

function textRange(root: HTMLElement, start: number, length: number) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0;
  let startNode: Text | null = null;
  let endNode: Text | null = null;
  let startOffset = 0;
  let endOffset = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const next = offset + node.data.length;
    if (!startNode && start >= offset && start <= next) {
      startNode = node;
      startOffset = Math.max(0, start - offset);
    }
    if (startNode && start + length <= next) {
      endNode = node;
      endOffset = Math.max(0, start + length - offset);
      break;
    }
    offset = next;
  }
  if (!startNode || !endNode) return null;
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, endOffset);
  return range;
}

function locateAnnotation(root: HTMLElement, annotation: Annotation) {
  const text = root.textContent || "";
  const candidates: number[] = [];
  let cursor = 0;
  while (cursor <= text.length) {
    const index = text.indexOf(annotation.exact, cursor);
    if (index < 0) break;
    candidates.push(index);
    cursor = index + Math.max(1, annotation.exact.length);
  }
  if (!candidates.length) return null;
  const best = candidates.map((index) => {
    const before = text.slice(Math.max(0, index - annotation.prefix.length), index);
    const after = text.slice(index + annotation.exact.length, index + annotation.exact.length + annotation.suffix.length);
    let score = 0;
    if (annotation.prefix && before.endsWith(annotation.prefix)) score += 2;
    if (annotation.suffix && after.startsWith(annotation.suffix)) score += 2;
    return { index, score };
  }).sort((a, b) => b.score - a.score)[0];
  return textRange(root, best.index, annotation.exact.length);
}

const readingBlockSelector = "h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,table";

function normalizedAnchorText(element: Element) {
  return (element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 180);
}

function readingAnchor(root: HTMLElement, readingLine: number) {
  const blocks = [...root.querySelectorAll<HTMLElement>(readingBlockSelector)]
    .filter((element) => normalizedAnchorText(element));
  const crossing = blocks
    .filter((element) => {
      const rect = element.getBoundingClientRect();
      return rect.top <= readingLine && rect.bottom > readingLine;
    })
    .sort((left, right) => left.getBoundingClientRect().height - right.getBoundingClientRect().height);
  const block = crossing[0] || blocks
    .filter((element) => element.getBoundingClientRect().top <= readingLine)
    .at(-1) || blocks[0];
  if (!block) return { anchorText: "", anchorTag: "", anchorOffset: 0, anchorOrdinal: 0 };
  const anchorText = normalizedAnchorText(block);
  const anchorTag = block.tagName.toLowerCase();
  const matches = blocks.filter((element) => element.tagName.toLowerCase() === anchorTag && normalizedAnchorText(element) === anchorText);
  return {
    anchorText,
    anchorTag,
    anchorOffset: Math.max(0, readingLine - block.getBoundingClientRect().top),
    anchorOrdinal: Math.max(0, matches.indexOf(block)),
  };
}

function restoreAnchor(root: HTMLElement, scroller: HTMLElement, saved: ReturnType<typeof readReadingProgress>) {
  if (!saved?.anchorText) return false;
  const selector = saved.anchorTag && /^[a-z][a-z0-9]*$/i.test(saved.anchorTag)
    ? saved.anchorTag
    : readingBlockSelector;
  const exactMatches = [...root.querySelectorAll<HTMLElement>(selector)]
    .filter((element) => normalizedAnchorText(element) === saved.anchorText);
  const partialMatches = exactMatches.length ? exactMatches : [...root.querySelectorAll<HTMLElement>(selector)]
    .filter((element) => normalizedAnchorText(element).includes(saved.anchorText));
  const target = partialMatches[Math.min(saved.anchorOrdinal, Math.max(0, partialMatches.length - 1))];
  if (!target) return false;
  const readingOffset = Math.min(180, scroller.clientHeight * .28);
  const scrollerTop = scroller.getBoundingClientRect().top;
  const targetTop = scroller.scrollTop + target.getBoundingClientRect().top + saved.anchorOffset - scrollerTop - readingOffset;
  scroller.scrollTo({ top: Math.max(0, Math.min(targetTop, scroller.scrollHeight - scroller.clientHeight)) });
  return true;
}

export function AnnotationReader({ detail, annotations, onAnnotationsChange, onOpenNote, onSelectNote, note, sequence, resumeKey = 0, backLabel, focusMode, onFocusModeChange, onUpdateMastery, onBack }: AnnotationReaderProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const rangesRef = useRef(new Map<string, Range>());
  const [fontSize, setFontSize] = useState(() => {
    const saved = Number(window.localStorage.getItem("reader-font-size"));
    return [16, 18, 20, 22].includes(saved) ? saved : 18;
  });
  const [draft, setDraft] = useState<DraftSelection | null>(null);
  const [commenting, setCommenting] = useState(false);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState("");
  const [editingComment, setEditingComment] = useState("");
  const [masteryPending, setMasteryPending] = useState(false);
  const [masteryError, setMasteryError] = useState("");
  const [panelTab, setPanelTab] = useState<"annotations" | "ai">("annotations");
  const [panelOpen, setPanelOpen] = useState(false);
  const [aiReference, setAiReference] = useState<AiReference | null>(null);
  const [aiQuestion, setAiQuestion] = useState("");
  const [aiMessages, setAiMessages] = useState<AiEntry[]>([]);
  const [aiPending, setAiPending] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiStatus, setAiStatus] = useState({ checking: true, available: false, model: "qwen3:4b" });
  const aiInputRef = useRef<HTMLTextAreaElement>(null);
  const noteAnnotations = useMemo(() => annotations.filter((item) => item.sourceId === detail.note.id), [annotations, detail.note.id]);
  const sequenceIndex = sequence.findIndex((item) => item.id === detail.note.id);
  const previousNote = sequenceIndex > 0 ? sequence[sequenceIndex - 1] : null;
  const nextNote = sequenceIndex >= 0 && sequenceIndex < sequence.length - 1 ? sequence[sequenceIndex + 1] : null;

  useEffect(() => {
    window.localStorage.setItem("reader-font-size", String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    setMasteryError("");
    setPanelTab("annotations");
    setPanelOpen(false);
    setAiReference(null);
    setAiQuestion("");
    setAiMessages([]);
    setAiError("");
  }, [detail.note.id]);

  useEffect(() => {
    const root = rootRef.current;
    const scroller = root?.closest<HTMLElement>(".reader-content");
    if (!root || !scroller) return;
    let saveTimer = 0;
    const snapshot = () => {
      const scrollableHeight = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const percent = scrollableHeight ? Math.round((scroller.scrollTop / scrollableHeight) * 100) : 100;
      const readingLine = scroller.getBoundingClientRect().top + Math.min(180, scroller.clientHeight * .28);
      const heading = [...root.querySelectorAll<HTMLElement>("h1,h2,h3,h4,h5,h6")]
        .filter((element) => element.getBoundingClientRect().top <= readingLine)
        .at(-1)?.textContent?.trim() || "";
      const anchor = readingAnchor(root, readingLine);
      return {
        noteId: detail.note.id,
        title: detail.note.title,
        scrollTop: scroller.scrollTop,
        scrollableHeight,
        percent,
        heading,
        ...anchor,
        updatedAt: Date.now(),
      };
    };
    let latestProgress = snapshot();
    const persist = () => writeReadingProgress(latestProgress);
    const schedulePersist = () => {
      latestProgress = snapshot();
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(persist, 250);
    };

    const saved = resumeKey ? readReadingProgress() : null;
    const restore = () => {
      if (saved?.noteId === detail.note.id) {
        const currentScrollableHeight = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
        if (!restoreAnchor(root, scroller, saved)) {
          const top = saved.scrollableHeight > 0
            ? (saved.scrollTop / saved.scrollableHeight) * currentScrollableHeight
            : 0;
          scroller.scrollTo({ top: Math.max(0, Math.min(top, currentScrollableHeight)) });
        }
      } else {
        scroller.scrollTo({ top: 0 });
      }
      latestProgress = snapshot();
      persist();
    };
    const frame = window.requestAnimationFrame(restore);
    const settleTimer = resumeKey ? window.setTimeout(restore, 180) : 0;
    const lateSettleTimer = resumeKey ? window.setTimeout(restore, 700) : 0;
    scroller.addEventListener("scroll", schedulePersist, { passive: true });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settleTimer);
      window.clearTimeout(lateSettleTimer);
      window.clearTimeout(saveTimer);
      persist();
      scroller.removeEventListener("scroll", schedulePersist);
    };
  }, [detail.note.id, detail.note.title, resumeKey]);

  useEffect(() => {
    let active = true;
    api.ollamaStatus()
      .then((status) => active && setAiStatus({ checking: false, available: status.available, model: status.model }))
      .catch(() => active && setAiStatus((status) => ({ ...status, checking: false, available: false })));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!focusMode) return;
    const exitFocusMode = (event: KeyboardEvent) => {
      if (event.key === "Escape") onFocusModeChange(false);
    };
    window.addEventListener("keydown", exitFocusMode);
    return () => window.removeEventListener("keydown", exitFocusMode);
  }, [focusMode, onFocusModeChange]);

  useEffect(() => {
    const root = rootRef.current;
    const registry = (CSS as unknown as { highlights?: { set: (key: string, value: unknown) => void; delete: (key: string) => void } }).highlights;
    const HighlightConstructor = (window as unknown as { Highlight?: new (...ranges: Range[]) => unknown }).Highlight;
    if (!root || !registry || !HighlightConstructor) return;
    const names = colors.map((color) => `vault-${color.id}`);
    names.forEach((name) => registry.delete(name));
    rangesRef.current.clear();
    const grouped = new Map<AnnotationColor, Range[]>();
    noteAnnotations.forEach((annotation) => {
      const range = locateAnnotation(root, annotation);
      if (!range) return;
      rangesRef.current.set(annotation.id, range);
      grouped.set(annotation.color, [...(grouped.get(annotation.color) || []), range]);
    });
    grouped.forEach((ranges, color) => registry.set(`vault-${color}`, new HighlightConstructor(...ranges)));
    return () => names.forEach((name) => registry.delete(name));
  }, [detail.note.content, noteAnnotations]);

  function handleSelection() {
    const root = rootRef.current;
    const selection = window.getSelection();
    if (!root || !selection || selection.isCollapsed || !selection.rangeCount) return;
    const range = selection.getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return;
    const exact = selection.toString().trim();
    if (!exact || exact.length > 12000) return;
    const before = document.createRange();
    before.selectNodeContents(root);
    before.setEnd(range.startContainer, range.startOffset);
    const after = document.createRange();
    after.selectNodeContents(root);
    after.setStart(range.endContainer, range.endOffset);
    const rect = range.getBoundingClientRect();
    setDraft({
      exact,
      prefix: before.toString().slice(-180),
      suffix: after.toString().slice(0, 180),
      heading: nearestHeading(range.startContainer, root),
      top: Math.max(8, rect.top - 48),
      left: Math.min(window.innerWidth - 250, Math.max(8, rect.left + rect.width / 2 - 118)),
    });
    setCommenting(false);
    setComment("");
  }

  async function save(color: AnnotationColor, note = comment) {
    if (!draft) return;
    setSaving(true);
    try {
      await api.createAnnotation({
        sourceId: detail.note.id,
        sourcePath: detail.note.path,
        sourceTitle: detail.note.title,
        exact: draft.exact,
        prefix: draft.prefix,
        suffix: draft.suffix,
        heading: draft.heading,
        color,
        comment: note,
        project: noteProject(detail.note),
        status: "open",
      });
      setDraft(null);
      setCommenting(false);
      setPanelTab("annotations");
      setPanelOpen(true);
      window.getSelection()?.removeAllRanges();
      onAnnotationsChange();
    } finally {
      setSaving(false);
    }
  }

  function jumpTo(annotation: Annotation) {
    const range = rangesRef.current.get(annotation.id);
    const element = range?.startContainer.parentElement;
    element?.scrollIntoView({ behavior: "smooth", block: "center" });
    element?.classList.add("annotation-flash");
    window.setTimeout(() => element?.classList.remove("annotation-flash"), 1100);
  }

  async function updateAnnotation(annotation: Annotation, changes: Partial<Pick<Annotation, "color" | "comment" | "status">>) {
    await api.updateAnnotation(annotation.id, changes);
    setEditingId("");
    onAnnotationsChange();
  }

  async function removeAnnotation(annotation: Annotation) {
    if (!window.confirm("删除这条高亮与批注？原始笔记不会受到影响。")) return;
    await api.deleteAnnotation(annotation.id);
    onAnnotationsChange();
  }

  async function changeMastery(mastery: Mastery) {
    if (masteryPending) return;
    setMasteryPending(true);
    setMasteryError("");
    try {
      await onUpdateMastery(note.id, mastery, note.masteryEvidence, note.reviewAt);
    } catch (reason) {
      setMasteryError(reason instanceof Error ? reason.message : "学习状态保存失败");
    } finally {
      setMasteryPending(false);
    }
  }

  async function refreshAiStatus() {
    setAiStatus((status) => ({ ...status, checking: true }));
    try {
      const status = await api.ollamaStatus();
      setAiStatus({ checking: false, available: status.available, model: status.model });
    } catch {
      setAiStatus((status) => ({ ...status, checking: false, available: false }));
    }
  }

  function askAiAboutSelection() {
    if (!draft) return;
    setAiReference({
      exact: draft.exact,
      context: `${draft.prefix}\n${draft.suffix}`.trim(),
      heading: draft.heading,
    });
    setAiMessages([]);
    setAiQuestion("");
    setAiError("");
    setPanelTab("ai");
    setPanelOpen(true);
    setDraft(null);
    window.getSelection()?.removeAllRanges();
    window.setTimeout(() => aiInputRef.current?.focus(), 0);
  }

  async function sendAiQuestion() {
    const question = aiQuestion.trim();
    if (!aiReference || !question || aiPending) return;
    const userEntry: AiEntry = { id: crypto.randomUUID(), role: "user", content: question };
    const history = aiMessages.filter((message) => !message.error).map(({ role, content }) => ({ role, content }));
    setAiMessages((messages) => [...messages, userEntry]);
    setAiQuestion("");
    setAiError("");
    setAiPending(true);
    try {
      const result = await api.ollamaChat({
        title: detail.note.title,
        selection: aiReference.exact,
        context: aiReference.context,
        question,
        history,
      });
      setAiMessages((messages) => [...messages, { id: crypto.randomUUID(), role: "assistant", content: result.answer, summary: result.summary }]);
      setAiStatus({ checking: false, available: true, model: result.model });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "本地 AI 回答失败";
      setAiError(message);
      setAiMessages((messages) => [...messages, { id: crypto.randomUUID(), role: "assistant", content: message, error: true }]);
      setAiStatus((status) => ({ ...status, checking: false, available: false }));
    } finally {
      setAiPending(false);
      window.setTimeout(() => aiInputRef.current?.focus(), 0);
    }
  }

  return (
    <main
      className={`note-reader density-immersive mobile-visible ${focusMode ? "is-focus-mode" : ""} ${panelTab === "ai" ? "is-ai-open" : ""} ${panelOpen ? "panel-is-open" : ""}`}
      style={{ "--reader-font-size": `${fontSize}px` } as CSSProperties}
    >
      <div className="reader-toolbar">
        <button className="reader-back" onClick={onBack} title={backLabel}><ArrowLeft size={16} /><span>{backLabel}</span></button>
        <span className={`layer-badge layer-${detail.note.layer}`}>{detail.note.layer} 层</span>
        <span className="reader-kind">{contentKindLabel(detail.note)}</span>
        <span className="reader-path">{detail.note.path}</span>
        <div className="reader-toolbar-actions">
          <button className="reader-tool" disabled={fontSize === 16} onClick={() => setFontSize((value) => Math.max(16, value - 2))} title="减小文字" aria-label="减小文字"><Minus size={15} /></button>
          <span className="reader-font-size" aria-label={`当前字号 ${fontSize} 像素`}>{fontSize}</span>
          <button className="reader-tool" disabled={fontSize === 22} onClick={() => setFontSize((value) => Math.min(22, value + 2))} title="增大文字" aria-label="增大文字"><Plus size={15} /></button>
          <button className="reader-tool" aria-pressed={focusMode} onClick={() => onFocusModeChange(!focusMode)} title={focusMode ? "退出专注阅读" : "专注阅读"} aria-label={focusMode ? "退出专注阅读" : "专注阅读"}>{focusMode ? <Minimize2 size={15} /> : <Maximize2 size={15} />}</button>
          <a href={`obsidian://open?vault=Obsidian%20Vault&file=${encodeURIComponent(detail.note.id)}`} title="在 Obsidian 打开" aria-label="在 Obsidian 打开"><ExternalLink size={15} /></a>
        </div>
      </div>
      <div className="reader-learning-bar">
        <div className="reader-sequence-count">
          <small>学习顺序</small>
          <strong>{sequenceIndex >= 0 ? String(sequenceIndex + 1).padStart(2, "0") : "--"}<i>/</i>{sequence.length ? String(sequence.length).padStart(2, "0") : "--"}</strong>
        </div>
        <div className="reader-sequence-progress" aria-label={`学习顺序 ${sequenceIndex + 1} / ${sequence.length}`}><span style={{ width: sequenceIndex >= 0 && sequence.length ? `${((sequenceIndex + 1) / sequence.length) * 100}%` : "0%" }} /></div>
        <div className="reader-sequence-nav">
          <button disabled={!previousNote} onClick={() => previousNote && onSelectNote(previousNote.id)} title={previousNote ? `上一篇：${previousNote.title}` : "已经是第一篇"}><ChevronLeft size={15} /><span>{previousNote ? "上一篇" : "第一篇"}</span></button>
          <label className={`reader-mastery state-${note.mastery}`}>
            {masteryPending && <LoaderCircle className="mastery-spinner" size={13} />}
            <span>学习状态</span>
            <select value={note.mastery} disabled={masteryPending} onChange={(event) => changeMastery(event.target.value as Mastery)} aria-label={`${note.title}的学习状态`}>
              {masteryStates.map((state) => <option key={state.id} value={state.id}>{state.label}</option>)}
            </select>
          </label>
          <button disabled={!nextNote} onClick={() => nextNote && onSelectNote(nextNote.id)} title={nextNote ? `下一篇：${nextNote.title}` : "已经完成当前顺序"}><span>{nextNote ? "下一篇" : "已到末篇"}</span><ChevronRight size={15} /></button>
        </div>
        {masteryError && <p className="reader-mastery-error" role="alert">{masteryError}</p>}
      </div>
      <article className="reader-content" onMouseUp={handleSelection}>
        <MarkdownView content={detail.note.content} onOpenNote={onOpenNote} rootRef={rootRef} sourcePath={detail.note.path} />
      </article>
      <div className="reader-assist-bar" aria-label="阅读辅助工具">
        <button onClick={() => { setPanelTab("annotations"); setPanelOpen(true); }}><Highlighter size={17} /><span>批注</span>{!!noteAnnotations.length && <small>{noteAnnotations.length}</small>}</button>
        <button onClick={() => { setPanelTab("ai"); setPanelOpen(true); }}><Bot size={17} /><span>问 AI</span><i className={`ai-status-dot ${aiStatus.available ? "is-ready" : ""}`} /></button>
      </div>
      <aside className={`annotation-panel ${panelOpen ? "is-open" : ""}`}>
        <button className="annotation-sheet-handle" onClick={() => setPanelOpen(false)} aria-label="收起阅读辅助面板"><span /></button>
        <div className="annotation-tabs" role="tablist" aria-label="阅读辅助工具">
          <button role="tab" aria-selected={panelTab === "annotations"} onClick={() => { setPanelTab("annotations"); setPanelOpen(true); }}><Highlighter size={14} /><span>批注</span><small>{noteAnnotations.length}</small></button>
          <button role="tab" aria-selected={panelTab === "ai"} onClick={() => { setPanelTab("ai"); setPanelOpen(true); }}><Bot size={14} /><span>问 AI</span><i className={`ai-status-dot ${aiStatus.available ? "is-ready" : ""}`} /></button>
        </div>
        {panelTab === "annotations" ? <>
          {!noteAnnotations.length && <div className="annotation-empty"><MessageSquareText size={20} /><p>选中正文即可高亮或写批注。</p></div>}
          <div className="annotation-list">
            {noteAnnotations.map((annotation) => (
              <section className={`annotation-item color-${annotation.color}`} key={annotation.id}>
                <button className="annotation-quote" onClick={() => jumpTo(annotation)}>
                  <small>{annotation.heading || "正文"}</small>
                  <q>{annotation.exact}</q>
                </button>
                {editingId === annotation.id ? (
                  <div className="annotation-edit"><textarea value={editingComment} onChange={(event) => setEditingComment(event.target.value)} autoFocus /><button onClick={() => updateAnnotation(annotation, { comment: editingComment })}><Check size={13} />保存</button></div>
                ) : annotation.comment && <p>{annotation.comment}</p>}
                <div className="annotation-actions">
                  <div className="annotation-swatches">{colors.map((color) => <button key={color.id} className={`swatch ${color.id} ${annotation.color === color.id ? "is-active" : ""}`} title={color.label} onClick={() => updateAnnotation(annotation, { color: color.id })} />)}</div>
                  <button title="编辑批注" onClick={() => { setEditingId(annotation.id); setEditingComment(annotation.comment); }}><Pencil size={12} /></button>
                  <button title="删除批注" onClick={() => removeAnnotation(annotation)}><Trash2 size={12} /></button>
                </div>
              </section>
            ))}
          </div>
          <div className="related-panel">
            <h3><Link2 size={13} />相关连接</h3>
            {[...detail.incoming, ...detail.outgoing].slice(0, 6).map((note) => <button key={note.id} onClick={() => onSelectNote(note.id)}>{note.title}</button>)}
          </div>
        </> : <section className="ai-reader-panel" aria-label="本地 AI 问答">
          <header className="ai-panel-status">
            <span><i className={`ai-status-dot ${aiStatus.available ? "is-ready" : ""}`} />{aiStatus.checking ? "正在检查" : aiStatus.available ? `${aiStatus.model} 就绪` : "Ollama 未连接"}</span>
            <button onClick={refreshAiStatus} disabled={aiStatus.checking} title="重新检查本地 AI" aria-label="重新检查本地 AI"><RefreshCw size={13} /></button>
          </header>
          {!aiReference ? <div className="ai-panel-empty"><Bot size={22} /><strong>选一段，再问</strong><p>选中正文中的概念、公式或论证，然后点击工具条里的“问 AI”。</p></div> : <>
            <blockquote className="ai-reference">
              <header><span><Quote size={12} />{aiReference.heading || "当前选段"}</span><button onClick={() => { setAiReference(null); setAiMessages([]); setAiError(""); }} title="更换选段" aria-label="更换选段"><X size={13} /></button></header>
              <p>{aiReference.exact}</p>
            </blockquote>
            <div className="ai-thread" aria-live="polite">
              {!aiMessages.length && <p className="ai-thread-hint">可以让 AI 解释、举例、拆公式，或检查你的理解。</p>}
              {aiMessages.map((message) => <article key={message.id} className={`ai-entry role-${message.role} ${message.error ? "is-error" : ""}`}>
                <small>{message.role === "user" ? "你问" : "本地 AI"}</small>
                <p>{message.content}</p>
                {message.summary && <div className="ai-summary"><strong>一句话注释</strong><span>{message.summary}</span></div>}
              </article>)}
              {aiPending && <div className="ai-thinking"><LoaderCircle size={14} /><span>正在结合原文回答</span></div>}
            </div>
            <div className="ai-composer">
              <textarea ref={aiInputRef} value={aiQuestion} onChange={(event) => setAiQuestion(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); sendAiQuestion(); } }} placeholder={aiMessages.length ? "继续追问…" : "这段内容哪里不理解？"} disabled={aiPending} rows={3} />
              <button onClick={sendAiQuestion} disabled={aiPending || !aiQuestion.trim()} title="发送问题"><Send size={14} /><span>发送</span></button>
            </div>
            {aiError && <p className="ai-panel-error" role="alert">{aiError}</p>}
          </>}
        </section>}
      </aside>
      {draft && (
        <div className={`selection-toolbar ${commenting ? "is-commenting" : ""}`} style={{ top: draft.top, left: draft.left }} onMouseDown={(event) => event.preventDefault()}>
          <div className="selection-actions">
            {colors.map((color) => <button key={color.id} className={`highlight-choice ${color.id}`} title={`${color.label}高亮`} disabled={saving} onClick={() => save(color.id)}><span /></button>)}
            <button title="添加批注" onClick={() => setCommenting((value) => !value)}><MessageSquareText size={15} /></button>
            <button title="问本地 AI" aria-label="询问本地 AI" onClick={askAiAboutSelection}><Bot size={15} /></button>
            <button title="取消" onClick={() => setDraft(null)}><X size={15} /></button>
          </div>
          {commenting && <div className="selection-comment"><textarea value={comment} onChange={(event) => setComment(event.target.value)} placeholder="写下你的理解、问题或不同意见" autoFocus /><button disabled={saving || !comment.trim()} onClick={() => save("yellow")}><Check size={14} />保存批注</button></div>}
        </div>
      )}
    </main>
  );
}
