import { ArrowRight, CheckCircle2, Database, FileCheck2, FolderKanban, ShieldCheck } from "lucide-react";
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { BilibiliTool } from "./components/BilibiliTool";
import { CaptureComposer } from "./components/CaptureComposer";
import { Dashboard } from "./components/Dashboard";
import { Library } from "./components/Library";
import { KnowledgeIndex } from "./components/KnowledgeIndex";
import { Recommendations } from "./components/Recommendations";
import { Sidebar } from "./components/Sidebar";
import type { Mastery, MasteryEvidence, NoteSummary, VaultStatus, ViewName } from "./types";

const GraphView = lazy(() => import("./components/GraphView").then((module) => ({ default: module.GraphView })));
const ResearchPapers = lazy(() => import("./components/ResearchPapers").then((module) => ({ default: module.ResearchPapers })));

function ResearchView({ notes, onOpenNote }: { notes: NoteSummary[]; onOpenNote: (id: string) => void }) {
  const [section, setSection] = useState<"overview" | "papers" | "experiments" | "questions" | "outputs">("overview");
  const projectDefinitions = useMemo(() => [
    {
      id: "tailrank",
      name: "TailRank-HAMUR",
      description: "预算约束下的自适应 Adapter Rank",
      match: (note: NoteSummary) => note.id.startsWith("20-Work/TailRank-HAMUR") || /tailrank-hamur/i.test(note.project) || note.id === "10-Knowledge/Lab-Zhao/Paper-Notes/03-HAMUR",
      indexIds: ["20-Work/TailRank-HAMUR/README"],
    },
    {
      id: "evichain",
      name: "EviChain-LCR",
      description: "法律案例检索中的事件链与证据融合",
      match: (note: NoteSummary) => note.project === "EviChain-LCR" || note.id.startsWith("20-Work/EviChain-LCR"),
      indexIds: ["20-Work/EviChain-LCR/Index"],
    },
    {
      id: "zhao-lab",
      name: "赵翔宇实验室准备",
      description: "推荐系统研究脉络、论文阅读与 RA 能力准备",
      match: (note: NoteSummary) => /(?:Lab-Zhao|Zhao-Xiangyu|赵翔宇)/i.test(`${note.id} ${note.title} ${note.project}`),
      indexIds: ["10-Knowledge/Lab-Zhao/Preparation-Index", "10-Knowledge/Lab-Zhao/AML-Lab-RA-Preparation"],
    },
  ], []);
  const [projectId, setProjectId] = useState(projectDefinitions[0].id);
  const activeProject = projectDefinitions.find((item) => item.id === projectId) || projectDefinitions[0];
  const project = notes.filter(activeProject.match);
  const papers = project.filter((note) => note.type.toLowerCase() === "paper" && !/template|\{\{title\}\}/i.test(`${note.id} ${note.title}`));
  const experiments = project.filter((note) => /experiment|result|failure|实验|结果|复现/i.test(`${note.type} ${note.id} ${note.title} ${note.tags.join(" ")}`));
  const questions = project.filter((note) => /question|hypothesis|decision|plan|问题|假设|决策|研究计划/i.test(`${note.type} ${note.id} ${note.title}`));
  const outputs = project.filter((note) => /report|outline|output|draft|报告|综述|草稿/i.test(`${note.type} ${note.id} ${note.title}`));
  const knowledge = project.filter((note) => !papers.includes(note) && !experiments.includes(note) && !questions.includes(note) && !outputs.includes(note));
  const projectIndex = activeProject.indexIds.map((id) => notes.find((note) => note.id === id)).find(Boolean) || project[0];
  const sectionNotes = section === "papers" ? papers : section === "experiments" ? experiments : section === "questions" ? questions : outputs;
  const sectionLabels = { papers: "论文与文献", experiments: "实验记录", questions: "问题与假设", outputs: "输出草稿" } as const;
  return (
    <div className="research-page page-scroll density-standard">
      <header className="page-header"><div><p className="eyebrow">RESEARCH WORKSPACE</p><h1>研究</h1></div></header>
      <div className="project-switcher" role="tablist" aria-label="研究项目">
        {projectDefinitions.map((item) => {
          const count = notes.filter(item.match).length;
          return <button key={item.id} role="tab" aria-selected={projectId === item.id} className={projectId === item.id ? "is-active" : ""} onClick={() => { setProjectId(item.id); setSection("overview"); }}><span>{item.name}</span><small>{count} 篇</small></button>;
        })}
      </div>
      <section className="research-lead">
        <div><span className="research-mark"><FolderKanban size={19} /></span><div><p className="eyebrow">ACTIVE PROJECT</p><h2>{activeProject.name}</h2><p>{activeProject.description}</p></div></div>
        <button disabled={!projectIndex} onClick={() => projectIndex && onOpenNote(projectIndex.id)}>打开项目 <ArrowRight size={15} /></button>
      </section>
      <div className="research-tabs" role="tablist">
        {[{ id: "overview", label: "项目概览" }, ...Object.entries(sectionLabels).map(([id, label]) => ({ id, label }))].map((item) => <button role="tab" aria-selected={section === item.id} key={item.id} className={section === item.id ? "is-active" : ""} onClick={() => setSection(item.id as typeof section)}>{item.label}</button>)}
      </div>
      {section === "overview" ? (
        <div className="research-overview">
          <section className="research-thread" aria-label="项目研究脉络">
            {[
              { label: "来源", count: papers.length, hint: "论文与原始资料", target: "papers" as const },
              { label: "知识笔记", count: knowledge.length, hint: "方法与背景", target: "overview" as const },
              { label: "研究问题", count: questions.length, hint: "待验证判断", target: "questions" as const },
              { label: "实验", count: experiments.length, hint: "配置、结果与失败", target: "experiments" as const },
              { label: "输出", count: outputs.length, hint: "报告与草稿", target: "outputs" as const },
            ].map((item, index) => <button key={item.label} className={item.count ? "has-content" : ""} onClick={() => setSection(item.target)}><i>{String(index + 1).padStart(2, "0")}</i><strong>{item.count}</strong><span>{item.label}</span><small>{item.hint}</small></button>)}
          </section>
          <section className="work-panel">
            <div className="section-heading"><div><p className="eyebrow">PROJECT FILES</p><h2>{activeProject.name} 工作文件</h2></div><span>{project.length}</span></div>
            <div className="simple-note-list">{project.slice(0, 12).map((note) => <button key={note.id} onClick={() => onOpenNote(note.id)}><span className={`file-layer layer-${note.layer}`} /><span><strong>{note.title}</strong><small>{note.id.split("/").slice(-2).join(" / ")}</small></span><ArrowRight size={14} /></button>)}</div>
          </section>
        </div>
      ) : section === "papers" ? (
        <Suspense fallback={<div className="research-empty"><span className="spinner" />正在整理论文脉络</div>}>
          <ResearchPapers papers={papers} onOpenNote={onOpenNote} />
        </Suspense>
      ) : (
        <section className="research-section-list">
          <div className="section-heading"><div><p className="eyebrow">PROJECT COLLECTION</p><h2>{sectionLabels[section]}</h2></div><span>{sectionNotes.length}</span></div>
          <div className="simple-note-list">{sectionNotes.map((note) => <button key={note.id} onClick={() => onOpenNote(note.id)}><span className={`file-layer layer-${note.layer}`} /><span><strong>{note.title}</strong><small>{note.tags.slice(0, 3).join(" · ") || (note.type === "paper" ? "论文" : note.type)}</small></span><ArrowRight size={14} /></button>)}</div>
          {!sectionNotes.length && <div className="research-empty">这个项目还没有这类内容。</div>}
        </section>
      )}
    </div>
  );
}

function SettingsView({ status }: { status: VaultStatus | null }) {
  return (
    <div className="settings-page page-scroll">
      <header className="page-header"><div><p className="eyebrow">LOCAL SETTINGS</p><h1>设置</h1></div></header>
      <section className="settings-section">
        <h2>数据位置</h2>
        <div className="setting-row"><span className="setting-icon"><Database size={17} /></span><div><strong>Obsidian Vault</strong><code>{status?.vaultPath || "读取中…"}</code></div><span className="status-label good">已连接</span></div>
      </section>
      <section className="settings-section">
        <h2>写入边界</h2>
        <div className="setting-row"><span className="setting-icon"><FileCheck2 size={17} /></span><div><strong>A 层快速收集</strong><p>新素材写入 00-Capture/Web-Inbox</p></div><span className="status-label good">允许</span></div>
        <div className="setting-row"><span className="setting-icon"><ShieldCheck size={17} /></span><div><strong>C 层正式工作</strong><p>网页没有自动覆盖接口</p></div><span className="status-label protected">受保护</span></div>
      </section>
      <section className="settings-section">
        <h2>系统状态</h2>
        <div className="system-summary"><span><strong>{status?.notes ?? 0}</strong>笔记</span><span><strong>{status?.edges ?? 0}</strong>关系</span><span><strong>UTF-8</strong>编码</span><span><strong>本地</strong>运行</span></div>
      </section>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState<ViewName>("home");
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [notes, setNotes] = useState<NoteSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [readerOrigin, setReaderOrigin] = useState<ViewName>("library");
  const [resumeRequest, setResumeRequest] = useState<{ id: string; nonce: number } | null>(null);
  const [readingSequence, setReadingSequence] = useState<string[]>([]);
  const [libraryLayer, setLibraryLayer] = useState("all");
  const [bilibiliUrl, setBilibiliUrl] = useState("");
  const [toast, setToast] = useState("");
  const [loading, setLoading] = useState(true);
  const scrollPositions = useRef<Partial<Record<ViewName, number>>>({});
  const loadGeneration = useRef(0);

  const load = useCallback(async () => {
    const generation = ++loadGeneration.current;
    try {
      const [nextStatus, noteResult] = await Promise.all([api.status(), api.notes("", "all", 5000)]);
      if (generation !== loadGeneration.current) return;
      setStatus(nextStatus);
      setNotes(noteResult.notes);
    } catch (reason) {
      if (generation === loadGeneration.current) setToast(reason instanceof Error ? reason.message : "知识库读取失败");
    } finally {
      if (generation === loadGeneration.current) setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const syncLabel = useMemo(() => loading ? "正在读取" : `${status?.notes ?? 0} 篇已同步`, [loading, status]);

  function openNote(id: string, sequence: string[] = [], preserveResumeRequest = false) {
    if (view !== "library") scrollPositions.current[view] = document.querySelector<HTMLElement>(".page-scroll")?.scrollTop || 0;
    if (!preserveResumeRequest) setResumeRequest(null);
    let resolved = id;
    if (!notes.some((note) => note.id === resolved)) {
      const normalized = id.replace(/\.md$/i, "");
      resolved = notes.find((note) => note.id.endsWith(`/${normalized}`))?.id || normalized;
    }
    if (view !== "library") setReaderOrigin(view);
    if (sequence.length) {
      setReadingSequence(sequence);
    } else {
      const current = notes.find((note) => note.id === resolved);
      const cohort = current?.project
        ? notes.filter((note) => note.project === current.project)
        : current?.collection
          ? notes.filter((note) => note.collection === current.collection)
          : [];
      setReadingSequence(cohort
        .filter((note) => note.layer === "B" || note.layer === "C")
        .sort((left, right) => left.id.localeCompare(right.id, "zh-CN", { numeric: true }))
        .map((note) => note.id));
    }
    setSelectedId(resolved);
    window.localStorage.setItem("zhixu:last-reading", resolved);
    setLibraryLayer("all");
    setView("library");
  }

  function resumeNote(id: string) {
    setResumeRequest({ id, nonce: Date.now() });
    openNote(id, [], true);
  }

  function exitReader() {
    setSelectedId("");
    if (readerOrigin !== "library") {
      setView(readerOrigin);
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
        const scroller = document.querySelector<HTMLElement>(".page-scroll");
        if (scroller) scroller.scrollTop = scrollPositions.current[readerOrigin] || 0;
      }));
    }
  }

  function handleCaptured(note: NoteSummary) {
    setToast(`已保存：${note.title}`);
    load();
  }

  async function updateMastery(id: string, mastery: Mastery, evidence: MasteryEvidence[] = [], reviewAt = "") {
    const result = await api.updateMastery(id, mastery, evidence, reviewAt);
    setNotes((current) => current.map((note) => note.id === id ? result.note : note));
    const labels: Record<Mastery, string> = { unlearned: "未学习", learning: "学习中", review: "待复习", mastered: "已掌握" };
    setToast(`${labels[mastery]}：${result.note.title}`);
  }

  function openBilibili(url: string) {
    setBilibiliUrl(url);
    setView("capture");
  }

  function changeView(next: ViewName) {
    if (view !== "library") scrollPositions.current[view] = document.querySelector<HTMLElement>(".page-scroll")?.scrollTop || 0;
    if (next === "library") {
      setReaderOrigin("library");
      setReadingSequence([]);
    }
    setView(next);
    if (next !== "library") setSelectedId("");
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => {
      const scroller = document.querySelector<HTMLElement>(".page-scroll");
      if (scroller) scroller.scrollTop = scrollPositions.current[next] || 0;
    }));
  }

  const readerBackLabel: Record<ViewName, string> = {
    home: "返回首页",
    capture: "返回收集",
    library: "返回笔记列表",
    index: "返回知识索引",
    graph: "返回关系图",
    research: "返回研究",
    discover: "返回推荐",
    settings: "返回设置",
  };

  return (
    <div className="app-shell">
      <Sidebar active={view} onChange={changeView} syncLabel={syncLabel} />
      <main className="app-main">
        {loading && !status ? (
          <div className="app-loading app-loading-shell" aria-label="正在读取知识库"><div className="loading-header"><span className="loading-line short" /><span className="loading-line title" /></div><div className="loading-focus"><span className="spinner" /><strong>正在读取知识库</strong></div><div className="loading-rows">{[0, 1, 2, 3].map((item) => <span key={item} />)}</div></div>
        ) : (
          <>
            {view === "home" && <Dashboard status={status} notes={notes} onView={changeView} onOpenNote={openNote} onResumeNote={resumeNote} onCaptured={handleCaptured} onBilibili={openBilibili} onRefresh={load} />}
            {view === "capture" && (
              <div className="capture-page page-scroll">
                <header className="page-header capture-page-header"><div><p className="eyebrow">QUICK CAPTURE</p><h1>收集新素材</h1><p>保存后回到首页，由你决定是否生成知识笔记。</p></div></header>
                <div className="capture-layout">
                  <div className="capture-manual"><div className="capture-method-heading"><span>A</span><div><strong>网页、文字或灵感</strong><small>粘贴后直接进入原始素材层</small></div></div><CaptureComposer onCaptured={handleCaptured} onBilibili={openBilibili} /><div className="capture-rules"><CheckCircle2 size={16} /><span>原始内容会完整保留。</span></div></div>
                  <BilibiliTool initialUrl={bilibiliUrl} onCaptured={handleCaptured} />
                </div>
              </div>
            )}
            {view === "library" && <Library notes={notes} initialId={selectedId} initialLayer={libraryLayer} readingSequence={readingSequence} resumeRequest={resumeRequest} backLabel={readerBackLabel[readerOrigin]} onOpenByTarget={openNote} onExitReader={exitReader} onUpdateMastery={updateMastery} />}
            {view === "index" && <KnowledgeIndex notes={notes} onOpenNote={openNote} onUpdateMastery={updateMastery} />}
            {view === "graph" && (
              <Suspense fallback={<div className="app-loading"><span className="spinner" /><strong>正在打开关系图</strong></div>}>
                <GraphView notes={notes} onOpenNote={openNote} />
              </Suspense>
            )}
            {view === "research" && <ResearchView notes={notes} onOpenNote={openNote} />}
            {view === "discover" && <Recommendations onOpenNote={openNote} onCaptured={handleCaptured} />}
            {view === "settings" && <SettingsView status={status} />}
          </>
        )}
      </main>
      {toast && <div className="toast"><CheckCircle2 size={16} />{toast}</div>}
    </div>
  );
}
