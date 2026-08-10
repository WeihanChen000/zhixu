import { ArrowUp, Link2, LoaderCircle, Paperclip } from "lucide-react";
import { useMemo, useState } from "react";
import { api } from "../api";
import type { NoteSummary } from "../types";

interface CaptureComposerProps {
  compact?: boolean;
  onCaptured: (note: NoteSummary) => void;
  onBilibili: (url: string) => void;
}

export function CaptureComposer({ compact = false, onCaptured, onBilibili }: CaptureComposerProps) {
  const [text, setText] = useState("");
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const trimmed = text.trim();
  const isUrl = /^https?:\/\//i.test(trimmed);
  const isBilibili = /bilibili\.com\/video\/BV[0-9A-Za-z]{10}/i.test(trimmed);
  const inferredTitle = useMemo(() => title.trim() || (isBilibili ? "B站学习素材" : isUrl ? "网页素材" : trimmed.split(/\r?\n/)[0]?.slice(0, 60)), [title, isBilibili, isUrl, trimmed]);

  async function submit() {
    if (!trimmed) return;
    if (isBilibili) {
      onBilibili(trimmed);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await api.capture({
        title: inferredTitle || "未命名素材",
        content: isUrl ? "" : trimmed,
        sourceUrl: isUrl ? trimmed : "",
        sourceType: isUrl ? "web" : "manual",
      });
      setText("");
      setTitle("");
      onCaptured(result.note);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "保存失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={`capture-composer ${compact ? "is-compact" : ""}`}>
      {!compact && (
        <input
          className="capture-title"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="标题（可不填）"
          aria-label="素材标题"
        />
      )}
      <textarea
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="粘贴网页、B站链接，或者记下一条想法…"
        aria-label="快速收集内容"
        rows={compact ? 2 : 5}
        onKeyDown={(event) => {
          if ((event.ctrlKey || event.metaKey) && event.key === "Enter") submit();
        }}
      />
      <div className="composer-actions">
        <div className="composer-hint">
          {isBilibili ? <><span className="source-dot bili" />识别为 B站视频</> : isUrl ? <><Link2 size={14} />识别为网页</> : <><Paperclip size={14} />保存到 A 层</>}
        </div>
        <button className="send-button" onClick={submit} disabled={!trimmed || saving} title={isBilibili ? "进入 B站处理" : "保存到 Inbox"}>
          {saving ? <LoaderCircle className="spin" size={17} /> : <ArrowUp size={17} strokeWidth={2.2} />}
        </button>
      </div>
      {error && <p className="inline-error">{error}</p>}
    </section>
  );
}
