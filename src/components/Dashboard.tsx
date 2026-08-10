import { ArrowRight, BookOpenText, FlaskConical, Network, RotateCcw, Sparkles, SquareKanban } from "lucide-react";
import { readReadingProgress } from "../readingProgress";
import type { NoteSummary, VaultStatus, ViewName } from "../types";
import { GrowthWorkbench } from "./GrowthWorkbench";

interface DashboardProps {
  status: VaultStatus | null;
  notes: NoteSummary[];
  onView: (view: ViewName) => void;
  onOpenNote: (id: string) => void;
  onResumeNote: (id: string) => void;
  onCaptured: (note: NoteSummary) => void;
  onBilibili: (url: string) => void;
  onRefresh: () => Promise<void> | void;
}

const dateFormatter = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric", weekday: "long" });

export function Dashboard({ status, notes, onView, onOpenNote, onResumeNote, onCaptured, onBilibili, onRefresh }: DashboardProps) {
  const roadmap = notes.find((note) => note.id.includes("Physics-to-AI-RA-16-Week-Plan"));
  const hamur = notes.find((note) => note.id === "20-Work/TailRank-HAMUR/README");
  const matrix = notes.find((note) => note.id.includes("AI-Capability-Matrix"));
  const recent = notes.slice(0, 6);
  const pendingB = notes.filter((note) => note.layer === "B" && ["draft", "queued", "reading"].includes(note.status)).length;
  const readingProgress = readReadingProgress();
  const lastReadingId = readingProgress?.noteId || window.localStorage.getItem("zhixu:last-reading") || "";
  const continueReading = notes.find((note) => note.id === lastReadingId)
    || notes.find((note) => note.mastery === "learning")
    || notes.find((note) => note.layer === "B");
  const continueDetail = readingProgress && continueReading && readingProgress.noteId === continueReading.id
    ? `${readingProgress.percent > 0 ? `上次读到 ${Math.max(1, readingProgress.percent)}%` : "从开头继续"}${readingProgress.heading ? ` · ${readingProgress.heading}` : ""}`
    : "从文章开头开始";
  const reviewNotes = notes.filter((note) => note.mastery === "review").sort((left, right) => (left.reviewAt || "9999").localeCompare(right.reviewAt || "9999"));
  const nextResearch = notes.find((note) => note.layer === "C" && /next|下一步|todo|待办|question|问题/i.test(`${note.title} ${note.id} ${note.status}`)) || hamur || notes.find((note) => note.layer === "C");
  const nextAction = status?.pendingAnnotations
    ? { label: `整理 ${status.pendingAnnotations} 条阅读批注`, hint: "把阅读痕迹转成自己的知识", view: "library" as const }
    : pendingB
      ? { label: `核对 ${pendingB} 条知识草稿`, hint: "确认后再建立正式关系", view: "library" as const }
      : { label: "继续 TailRank-HAMUR", hint: "推进一个可验证的研究问题", view: "research" as const };

  return (
    <div className="dashboard-page page-scroll density-standard">
      <header className="dashboard-header">
        <div><p className="eyebrow">{dateFormatter.format(new Date())}</p><h1>今天从哪里继续</h1></div>
        <button className="quiet-button" onClick={() => onView("graph")}><Network size={15} />打开关系图</button>
      </header>

      <GrowthWorkbench notes={notes} onOpenNote={onOpenNote} onCaptured={onCaptured} onBilibili={onBilibili} onRefresh={onRefresh} />

      <section className="learning-launchpad" aria-label="今日学习进度">
        <header className="launchpad-heading">
          <p className="eyebrow">TODAY'S THREAD</p>
          <h2>学习主线</h2>
          <p>把今天接到昨天之后。</p>
        </header>
        <div className="learning-trace">
          <button className="resume-reading" disabled={!continueReading} onClick={() => continueReading && onResumeNote(continueReading.id)}>
            <span className="launch-icon"><BookOpenText size={17} /></span>
            <span><small>一键接着看</small><strong>{continueReading?.title || "从索引选择一篇文章"}</strong><em>{continueDetail}</em></span>
            <ArrowRight size={15} />
          </button>
          <button disabled={!reviewNotes.length} onClick={() => reviewNotes[0] && onOpenNote(reviewNotes[0].id)}>
            <span className="launch-icon review"><RotateCcw size={17} /></span>
            <span><small>待复习知识 · {reviewNotes.length}</small><strong>{reviewNotes[0]?.title || "目前没有待复习内容"}</strong></span>
            <ArrowRight size={15} />
          </button>
          <button disabled={!nextResearch} onClick={() => nextResearch && onOpenNote(nextResearch.id)}>
            <span className="launch-icon research"><SquareKanban size={17} /></span>
            <span><small>研究项目下一步</small><strong>{nextResearch?.title || "暂未设置研究项目"}</strong></span>
            <ArrowRight size={15} />
          </button>
        </div>
      </section>

      <div className="dashboard-grid">
        <section className="work-panel focus-panel">
          <div className="section-heading"><div><p className="eyebrow">CURRENT FOCUS</p><h2>学习与研究</h2></div><FlaskConical size={18} /></div>
          <div className="focus-list">
            {roadmap && <button onClick={() => onOpenNote(roadmap.id)}><span className="focus-index">01</span><span><strong>16 周主路线</strong><small>物理 → PyTorch → 推荐系统 → HAMUR</small></span><ArrowRight size={15} /></button>}
            {hamur && <button onClick={() => onOpenNote(hamur.id)}><span className="focus-index">02</span><span><strong>TailRank-HAMUR</strong><small>当前核心研究项目</small></span><ArrowRight size={15} /></button>}
            {matrix && <button onClick={() => onOpenNote(matrix.id)}><span className="focus-index">03</span><span><strong>AI 能力矩阵</strong><small>用代码和实验补齐能力证据</small></span><ArrowRight size={15} /></button>}
          </div>
        </section>

        <section className="work-panel next-panel">
          <div className="section-heading"><div><p className="eyebrow">NEXT ACTION</p><h2>现在只做这一件事</h2></div><Sparkles size={16} /></div>
          <button className="next-action-button" onClick={() => onView(nextAction.view)}><span><strong>{nextAction.label}</strong><small>{nextAction.hint}</small></span><ArrowRight size={16} /></button>
          <button className="text-action" onClick={() => onView("discover")}>浏览为你推荐 <ArrowRight size={14} /></button>
        </section>
      </div>

      <section className="recent-section">
        <div className="section-heading"><div><p className="eyebrow">RECENTLY UPDATED</p><h2>最近修改</h2></div><button className="text-action" onClick={() => onView("library")}>全部笔记 <ArrowRight size={14} /></button></div>
        <div className="recent-list">
          {recent.map((note) => (
            <button key={note.id} onClick={() => onOpenNote(note.id)}>
              <span className={`file-layer layer-${note.layer}`} />
              <span><strong>{note.title}</strong><small>{note.id}</small></span>
              <time>{new Intl.DateTimeFormat("zh-CN", { month: "2-digit", day: "2-digit" }).format(note.modifiedAt)}</time>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
