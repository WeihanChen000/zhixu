import crypto from "node:crypto";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import matter from "gray-matter";

const MANAGED_START = "<!-- language-learning-sync:start -->";
const MANAGED_END = "<!-- language-learning-sync:end -->";
const LANGUAGES = new Set(["english", "cantonese"]);

function safeFilename(value) {
  const cleaned = String(value)
    .normalize("NFKC")
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 72);
  return cleaned || "untitled";
}

function timestamp(seconds) {
  const value = Number(seconds || 0);
  return value > 0 ? new Date(value * 1000).toISOString() : "";
}

function scoreLabel(score) {
  return ({ 0: "需要加强", 1: "有点模糊", 2: "已记住" })[Number(score)] || "已学习";
}

function cleanItem(raw) {
  const language = String(raw.language || "").toLowerCase();
  if (!LANGUAGES.has(language)) throw new Error("学习条目的语言不受支持");
  const text = String(raw.text || "").trim().slice(0, 300);
  if (!text) throw new Error("学习条目缺少正文");
  return {
    language,
    text,
    meaning: String(raw.meaning || "").trim().slice(0, 2000),
    part: String(raw.part || "").trim().slice(0, 80),
    jyutping: String(raw.jyutping || "").trim().slice(0, 500),
    scene: String(raw.scene || "").trim().slice(0, 160),
    score: Math.max(0, Math.min(2, Number(raw.score) || 0)),
    reviews: Math.max(1, Number(raw.reviews) || 1),
    lastSeen: Math.max(0, Number(raw.lastSeen) || 0),
    dueAt: Math.max(0, Number(raw.dueAt) || 0),
  };
}

function noteIdentity(item) {
  if (item.language === "english") {
    return { directory: "English", filename: `${safeFilename(item.text.toLowerCase())}.md` };
  }
  const hash = crypto.createHash("sha1").update(item.text).digest("hex").slice(0, 8);
  return { directory: "Cantonese", filename: `${safeFilename(item.text)}-${hash}.md` };
}

function noteId(item) {
  const identity = noteIdentity(item);
  return `10-Knowledge/Language-Learning/${identity.directory}/${identity.filename.replace(/\.md$/i, "")}`;
}

function relatedItems(item, items) {
  const sameGroup = items.filter((candidate) => {
    if (candidate === item || candidate.language !== item.language) return false;
    if (item.language === "english") return Boolean(item.part && candidate.part === item.part);
    return Boolean(item.scene && candidate.scene === item.scene);
  });
  return sameGroup
    .sort((left, right) => right.lastSeen - left.lastSeen || left.text.localeCompare(right.text))
    .slice(0, 6);
}

function resources(item) {
  const encoded = encodeURIComponent(item.text);
  if (item.language === "english") {
    return [
      `- [Cambridge：释义与例句](https://dictionary.cambridge.org/dictionary/english/${encoded})`,
      `- [Merriam-Webster：美式释义](https://www.merriam-webster.com/dictionary/${encoded})`,
      `- [YouGlish：美式真实语境发音](https://youglish.com/pronounce/${encoded}/english/us)`,
    ];
  }
  return [
    `- [粤典 Words.hk：词义与用例](https://words.hk/zidin/?q=${encoded})`,
    `- [Forvo：粤语真人发音](https://forvo.com/search/${encoded}/yue/)`,
  ];
}

function managedBody(item, items) {
  const related = relatedItems(item, items);
  const detail = item.language === "english"
    ? `- **中文释义**：${item.meaning || "待补充"}\n- **词性**：${item.part || "未标注"}`
    : `- **普通话意思**：${item.meaning || "待补充"}\n- **粤拼**：${item.jyutping || "未标注"}\n- **使用场景**：${item.scene || "未分类"}`;
  const relationLabel = item.language === "english" ? "同词性已学词" : "同场景已学句";
  const relationLines = related.length
    ? related.map((candidate) => `- [[${noteId(candidate)}|${candidate.text}]]`).join("\n")
    : "- 暂无；后续同类内容同步后会自动建立链接。";
  return `${MANAGED_START}
## 学习内容

${detail}

## 记忆曲线

- **当前感受**：${scoreLabel(item.score)}
- **累计复习**：${item.reviews} 次
- **上次学习**：${timestamp(item.lastSeen) || "未记录"}
- **下次到期**：${timestamp(item.dueAt) || "待排程"}

## 例句与相关资料

${resources(item).join("\n")}

## ${relationLabel}

${relationLines}
${MANAGED_END}`;
}

function mergeManagedBody(existing, managed) {
  const start = existing.indexOf(MANAGED_START);
  const end = existing.indexOf(MANAGED_END);
  if (start >= 0 && end >= start) {
    return `${existing.slice(0, start)}${managed}${existing.slice(end + MANAGED_END.length)}`.trim();
  }
  if (!existing.trim()) return `${managed}\n\n## 我的补充\n\n`;
  return `${managed}\n\n${existing.trim()}`;
}

async function writeAtomic(target, content) {
  await fs.mkdir(path.dirname(target), { recursive: true });
  const temporary = `${target}.${crypto.randomBytes(6).toString("hex")}.tmp`;
  await fs.writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
  try {
    await fs.rename(temporary, target);
  } catch (error) {
    if (!existsSync(target) || !["EEXIST", "EPERM"].includes(error.code)) throw error;
    const backup = `${target}.${crypto.randomBytes(6).toString("hex")}.bak`;
    await fs.rename(target, backup);
    try {
      await fs.rename(temporary, target);
      await fs.unlink(backup);
    } catch (replacementError) {
      if (existsSync(backup) && !existsSync(target)) await fs.rename(backup, target);
      throw replacementError;
    }
  }
}

async function upsertNote(target, metadata, managed) {
  let existing = { data: {}, content: "" };
  if (existsSync(target)) {
    try {
      existing = matter(await fs.readFile(target, "utf8"));
    } catch {
      existing = { data: {}, content: await fs.readFile(target, "utf8") };
    }
  }
  const body = mergeManagedBody(existing.content, managed);
  const markdown = matter.stringify(`${body.trim()}\n`, { ...existing.data, ...metadata });
  const previous = existsSync(target) ? await fs.readFile(target, "utf8") : null;
  if (previous === markdown) return "unchanged";
  await writeAtomic(target, markdown);
  return previous === null ? "created" : "updated";
}

function indexBody(title, items) {
  const groups = new Map();
  for (const item of items) {
    const group = item.language === "english" ? item.part || "未标词性" : item.scene || "未分场景";
    groups.set(group, [...(groups.get(group) || []), item]);
  }
  const sections = [...groups.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([group, members]) => {
    const links = members.sort((left, right) => left.text.localeCompare(right.text)).map((item) => `- [[${noteId(item)}|${item.text}]] · ${scoreLabel(item.score)} · ${item.reviews} 次`).join("\n");
    return `## ${group}\n\n${links}`;
  });
  return `${MANAGED_START}\n# ${title}\n\n共 ${items.length} 条已学内容，由“随身语言小站”同步。\n\n${sections.join("\n\n")}\n${MANAGED_END}`;
}

export async function syncLanguageLearning({ vaultRoot, rawItems }) {
  const root = path.resolve(vaultRoot, "10-Knowledge", "Language-Learning");
  const items = rawItems.map(cleanItem);
  const unique = new Map(items.map((item) => [`${item.language}\u0000${item.text}`, item]));
  const normalized = [...unique.values()];
  const counts = { created: 0, updated: 0, unchanged: 0 };

  for (const item of normalized) {
    const identity = noteIdentity(item);
    const target = path.join(root, identity.directory, identity.filename);
    const now = new Date().toISOString();
    const result = await upsertNote(target, {
      title: item.text,
      type: "language-learning-item",
      layer: "B",
      status: item.dueAt && item.dueAt <= Date.now() / 1000 ? "due" : "learning",
      source: "usagi-language-pet",
      source_id: `${item.language}:${crypto.createHash("sha1").update(item.text).digest("hex").slice(0, 16)}`,
      language: item.language,
      tags: ["语言学习", item.language === "english" ? "英语" : "粤语", "记忆曲线"],
      topics: [item.language === "english" ? item.part : item.scene].filter(Boolean),
      reviews: item.reviews,
      score: item.score,
      last_reviewed: timestamp(item.lastSeen),
      next_review: timestamp(item.dueAt),
      synced_at: now,
    }, managedBody(item, normalized));
    counts[result] += 1;
  }

  const english = normalized.filter((item) => item.language === "english");
  const cantonese = normalized.filter((item) => item.language === "cantonese");
  const indexSpecs = [
    [path.join(root, "English", "Index.md"), "英语已学词", english],
    [path.join(root, "Cantonese", "Index.md"), "粤语已学句", cantonese],
  ];
  for (const [target, title, members] of indexSpecs) {
    if (!members.length) continue;
    await upsertNote(target, {
      title,
      type: "language-learning-index",
      layer: "B",
      source: "usagi-language-pet",
      tags: ["语言学习", "索引"],
    }, indexBody(title, members));
  }

  return { ...counts, total: normalized.length, english: english.length, cantonese: cantonese.length };
}
