import { Check, CircleAlert, Cpu, LoaderCircle, Play, RefreshCw, Save } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import type { HelperHealth, HelperJob, NoteSummary } from "../types";

interface BilibiliToolProps {
  initialUrl?: string;
  onCaptured: (note: NoteSummary) => void;
}

function jobMarkdown(job: HelperJob, url: string) {
  const summary = typeof job.summary === "string" ? job.summary : job.summary ? `\`\`\`json\n${JSON.stringify(job.summary, null, 2)}\n\`\`\`` : "暂无总结";
  return [
    `原始视频：${url}`,
    "",
    "## 候选摘要",
    "",
    summary,
    "",
    "## 原始转写",
    "",
    job.transcript || "本地助手未返回转写正文。",
    "",
    "> 此内容由本地模型生成，进入 B 层前需要人工核对。",
  ].join("\n");
}

export function BilibiliTool({ initialUrl = "", onCaptured }: BilibiliToolProps) {
  const rootRef = useRef<HTMLElement>(null);
  const [url, setUrl] = useState(initialUrl);
  const [health, setHealth] = useState<HelperHealth | null>(null);
  const [job, setJob] = useState<HelperJob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!initialUrl) return;
    setUrl(initialUrl);
    window.setTimeout(() => rootRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
  }, [initialUrl]);

  const [starting, setStarting] = useState(true);

  async function ensureReady() {
    setStarting(true);
    setError("");
    try {
      let result: HelperHealth;
      try {
        result = await api.helperHealth();
      } catch {
        result = (await api.startHelper()).health;
      }
      setHealth(result);
      return result;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "语音识别组件启动失败";
      setHealth({ ok: false, error: message });
      setError(message);
      return null;
    } finally {
      setStarting(false);
    }
  }

  useEffect(() => { ensureReady(); }, []);

  useEffect(() => {
    if (!job?.id || ["completed", "failed", "superseded"].includes(job.status)) return;
    const timer = window.setInterval(async () => {
      try {
        const result = await api.helperJob(job.id);
        setJob(result.job);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "读取任务状态失败");
      }
    }, 2200);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status]);

  async function start() {
    if (!url.trim()) return setError("请粘贴 B站视频链接");
    setBusy(true);
    setError("");
    try {
      const currentHealth = ready ? health : await ensureReady();
      if (!currentHealth?.ok || !currentHealth.asrModelReady) throw new Error("语音识别模型还没有准备好，请稍后重试");
      const result = await api.createHelperJob(url.trim());
      setJob(result.job);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "任务创建失败");
    } finally {
      setBusy(false);
    }
  }

  async function saveResult() {
    if (!job) return;
    setBusy(true);
    try {
      const result = await api.capture({
        title: `${String(job.title || job.bvid || "B站视频")} · 转写`,
        content: jobMarkdown(job, url),
        sourceUrl: url,
        sourceType: "bilibili",
      });
      onCaptured(result.note);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败");
    } finally {
      setBusy(false);
    }
  }

  const ready = health?.ok && health.asrModelReady;
  const active = job && !["completed", "failed", "superseded"].includes(job.status);

  return (
    <section className="bilibili-tool" ref={rootRef}>
      <div className="tool-heading">
        <div><span className="capture-method-letter">A</span><div><h2>B站视频转写</h2><p>自动使用本机 Qwen 识别</p></div></div>
        <button className="icon-button" onClick={ensureReady} title="重新启动并检测"><RefreshCw className={starting ? "spin" : ""} size={15} /></button>
      </div>

      <div className={`helper-state ${ready ? "is-ready" : ""}`}>
        {ready ? <Check size={16} /> : starting ? <LoaderCircle className="spin" size={16} /> : <CircleAlert size={16} />}
        <div><strong>{ready ? "可以开始转写" : starting ? "正在准备语音识别" : health?.ok ? "模型尚未准备" : "语音识别需要修复"}</strong><span>{ready ? `${health?.asrModel || "Qwen ASR"} 已在本机运行` : starting ? "第一次启动可能需要几秒" : health?.error || "点击右上角重试"}</span></div>
        {health?.computeBackend && <span className="compute-chip"><Cpu size={12} />{health.computeBackend}</span>}
      </div>

      <label className="field-label">视频链接<input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://www.bilibili.com/video/BV…" /></label>
      {job && (
        <div className={`job-state status-${job.status}`}>
          <div className="job-line"><strong>{job.message || job.status}</strong><span>{Math.round(Number(job.percent || 0))}%</span></div>
          <div className="progress-track"><span style={{ width: `${Math.max(2, Number(job.percent || 0))}%` }} /></div>
          {job.error && <p>{job.error}</p>}
        </div>
      )}

      {error && <p className="inline-error">{error}</p>}
      <div className="tool-actions">
        <button className="primary-action" onClick={start} disabled={busy || !!active || starting || !ready || !url.trim()}>
          {busy || active || starting ? <LoaderCircle className="spin" size={16} /> : <Play size={15} />}
          {active ? "正在转写" : starting ? "准备中" : "开始转写"}
        </button>
        {job?.status === "completed" && <button onClick={saveResult} disabled={busy}><Save size={15} />保存为 A 层素材</button>}
      </div>
    </section>
  );
}
