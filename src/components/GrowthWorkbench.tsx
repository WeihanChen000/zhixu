import { ArrowRight, BookCheck, Check, FileText, Inbox, LoaderCircle, PenLine, ShieldCheck, Sparkles } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../api";
import type { NoteSummary } from "../types";
import { CaptureComposer } from "./CaptureComposer";

interface GrowthWorkbenchProps {
  notes: NoteSummary[];
  onOpenNote: (id: string) => void;
  onCaptured: (note: NoteSummary) => void;
  onBilibili: (url: string) => void;
  onRefresh: () => Promise<void> | void;
}

export function GrowthWorkbench({ notes, onOpenNote, onCaptured, onBilibili, onRefresh }: GrowthWorkbenchProps) {
  const pending = useMemo(() => notes
    .filter((note) => {
      if (note.layer !== "A" || !["", "inbox", "draft"].includes(note.status)) return false;
      const normalized = `${note.id}/${note.title}`.replace(/\\/g, "/");
      const basename = note.id.split("/").pop() || "";
      if (/\{\{[^}]+\}\}|(^|\/)(templates?|模板)(\/|$)/i.test(normalized)) return false;
      return !/^(index|readme|home|inbox|contents?|目录|索引|导航)$/i.test(basename.trim());
    })
    .sort((left, right) => right.modifiedAt - left.modifiedAt), [notes]);
  const [busyAction, setBusyAction] = useState<"keep" | "refine" | "">("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const current = pending[0];
  const layerCounts = {
    A: notes.filter((note) => note.layer === "A").length,
    B: notes.filter((note) => note.layer === "B").length,
    C: notes.filter((note) => note.layer === "C").length,
    D: notes.filter((note) => note.layer === "D").length,
  };
  const draftB = notes.filter((note) => note.layer === "B" && ["draft", "queued"].includes(note.status)).length;

  async function decide(action: "keep" | "refine") {
    if (!current || busyAction) return;
    setBusyAction(action);
    setError("");
    setMessage(action === "refine" ? "本地 AI 正在生成 B 层草稿" : "正在保存你的决定");
    try {
      const result = await api.captureDecision(current.id, action);
      await onRefresh();
      if (action === "refine" && result.note) {
        setMessage("B 层草稿已生成，正在打开供你核对");
        onOpenNote(result.note.id);
      } else {
        setMessage("已保留原文，不会生成知识笔记");
      }
    } catch (reason) {
      setMessage("");
      setError(reason instanceof Error ? reason.message : "处理失败，请重试");
    } finally {
      setBusyAction("");
    }
  }

  return (
    <section className="growth-workbench" aria-labelledby="growth-title">
      <header className="growth-heading">
        <div><p className="eyebrow">KNOWLEDGE GROWTH</p><h2 id="growth-title">让收集的内容长成知识</h2></div>
        <span className={pending.length ? "needs-action" : "is-clear"}>{pending.length ? `${pending.length} 条等你决定` : "原料已处理完"}</span>
      </header>

      <div className="growth-pipeline" aria-label="知识库四层">
        <div className={pending.length ? "is-current" : ""}><i>A</i><span><strong>收集素材</strong><small>{layerCounts.A} 条 · {pending.length} 条待决定</small></span><Inbox size={18} /></div>
        <ArrowRight size={16} />
        <div className={!pending.length && draftB ? "is-current" : ""}><i>B</i><span><strong>形成知识</strong><small>{layerCounts.B} 篇 · {draftB} 篇待核对</small></span><BookCheck size={18} /></div>
        <ArrowRight size={16} />
        <div><i>C</i><span><strong>用于研究</strong><small>{layerCounts.C} 篇项目与输出</small></span><PenLine size={18} /></div>
        <ArrowRight size={16} />
        <div><i>D</i><span><strong>规则守护</strong><small>{layerCounts.D} 条规则</small></span><ShieldCheck size={18} /></div>
      </div>

      <div className="growth-action-area">
        {current ? (
          <div className="growth-decision">
            <div className="growth-source-icon"><FileText size={20} /></div>
            <div className="growth-source-copy">
              <small>A 层 · 待决定</small>
              <h3>{current.title}</h3>
              <p>{current.excerpt || "这条素材还没有可预览的正文。"}</p>
              <div className="growth-decision-actions">
                <button onClick={() => onOpenNote(current.id)}>查看原文</button>
                <button disabled={!!busyAction} onClick={() => decide("keep")}>{busyAction === "keep" ? <LoaderCircle className="spin" size={15} /> : <Check size={15} />}只保留原文</button>
                <button className="growth-primary" disabled={!!busyAction} onClick={() => decide("refine")}>{busyAction === "refine" ? <LoaderCircle className="spin" size={15} /> : <Sparkles size={15} />}生成 B 层草稿</button>
              </div>
            </div>
            {pending.length > 1 && <div className="growth-queue"><small>接下来</small>{pending.slice(1, 4).map((note) => <button key={note.id} onClick={() => onOpenNote(note.id)}>{note.title}</button>)}</div>}
          </div>
        ) : (
          <div className="growth-clear"><Check size={18} /><span><strong>A 层没有待处理素材</strong><small>下一条收集会出现在这里，由你决定是否提炼。</small></span></div>
        )}
        {(message || error) && <p className={`growth-feedback ${error ? "is-error" : ""}`} role="status">{error || message}</p>}
        <div className="growth-capture"><span><strong>收集下一条</strong><small>粘贴链接、视频或记下一段想法</small></span><CaptureComposer compact onCaptured={onCaptured} onBilibili={onBilibili} /></div>
      </div>
    </section>
  );
}
