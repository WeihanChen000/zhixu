import { ArrowUpRight, Bookmark, CheckCircle2, Compass, GitFork, GraduationCap, LibraryBig, Sparkles, ThumbsDown } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { api } from "../api";
import type { NoteSummary, Recommendation } from "../types";

interface RecommendationsProps {
  onOpenNote: (id: string) => void;
  onCaptured: (note: NoteSummary) => void;
}

const sourceIcons = { paper: LibraryBig, github: GitFork, course: GraduationCap, article: Compass };

export function Recommendations({ onOpenNote, onCaptured }: RecommendationsProps) {
  const [items, setItems] = useState<Recommendation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setLoading(true);
    api.recommendations().then((result) => setItems(result.recommendations)).catch((reason) => setError(reason.message)).finally(() => setLoading(false));
  }, []);
  useEffect(load, [load]);

  async function act(item: Recommendation, action: "collect" | "later" | "dismiss") {
    setBusyId(item.id);
    setError("");
    try {
      const result = await api.recommendationAction(item.id, action);
      if (result.note) onCaptured(result.note);
      load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "操作失败");
    } finally {
      setBusyId("");
    }
  }

  return (
    <div className="recommend-page page-scroll density-standard">
      <header className="page-header recommend-header">
        <div><p className="eyebrow">CONTROLLED DISCOVERY</p><h1>为你推荐</h1><p>这里只是候选内容。你主动收藏后，它才会进入 A 层。</p></div>
        <div className="recommend-safety"><CheckCircle2 size={14} /><span>人工确认写入</span></div>
      </header>
      <div className="recommend-layout">
        <section className="recommend-feed">
          <div className="section-heading"><div><p className="eyebrow">CANDIDATE FEED</p><h2>与你当前学习最相关</h2></div><span>{items.length}</span></div>
          {loading && <div className="feed-state"><span className="spinner" />正在根据知识库计算推荐</div>}
          {error && <div className="feed-state error-state">{error}</div>}
          {!loading && !items.length && <div className="feed-state"><Sparkles size={20} /><strong>候选池已经处理完</strong><span>之后可以在规则页添加新的信息源。</span></div>}
          {items.map((item) => {
            const Icon = sourceIcons[item.sourceType];
            return (
              <article className="recommend-item" key={item.id}>
                <div className="recommend-source"><span><Icon size={14} />{item.source}</span>{item.state === "later" && <em>稍后看</em>}</div>
                <h2>{item.title}</h2>
                <p className="recommend-summary">{item.summary}</p>
                <div className="recommend-evidence">
                  <p><strong>依据</strong><span>{item.relationship}</span></p>
                  <p><strong>来源</strong><span>{item.source} · {item.sourceUpdatedAt || "时间未核验"} · {item.relevanceLabel}</span></p>
                </div>
                {!!item.relatedNotes.length && <div className="related-notes"><small>关联现有笔记</small>{item.relatedNotes.map((note) => <button key={note.id} onClick={() => onOpenNote(note.id)}>{note.title}</button>)}</div>}
                <div className="recommend-topics">{item.topics.map((topic) => <span key={topic}>{topic}</span>)}</div>
                <div className="recommend-footer">
                  <div className="recommend-confidence"><span>{item.noveltyLabel}</span>{item.matchedTopics.slice(0, 2).map((topic) => <span key={topic}>命中：{topic}</span>)}</div>
                  <div className="recommend-actions">
                    <button className="primary-action" disabled={busyId === item.id} onClick={() => act(item, "collect")}><Bookmark size={14} />收进 A 层</button>
                    <button disabled={busyId === item.id} onClick={() => act(item, "later")} title="稍后看"><Bookmark size={14} /></button>
                    <a href={item.url} target="_blank" rel="noreferrer" title="打开原文"><ArrowUpRight size={14} /></a>
                    <button disabled={busyId === item.id} onClick={() => act(item, "dismiss")} title="不感兴趣"><ThumbsDown size={14} /></button>
                  </div>
                </div>
              </article>
            );
          })}
        </section>
        <aside className="recommend-rules">
          <p className="eyebrow">HOW IT GROWS</p>
          <h2>你控制正式知识</h2>
          <ol><li><span>1</span>系统寻找候选资料</li><li><span>2</span>解释它与你的关系</li><li><span>3</span>你决定是否收进 A 层</li><li><span>4</span>核对后才进入 B 层</li></ol>
          <p>“不感兴趣”只调整候选池，不会删除 Vault 中的任何内容。</p>
        </aside>
      </div>
    </div>
  );
}
