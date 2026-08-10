import crypto from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import chokidar from "chokidar";
import express from "express";
import matter from "gray-matter";
import { syncLanguageLearning } from "./language-learning.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.resolve(here, "..");
const vaultRoot = path.resolve(
  process.env.OBSIDIAN_VAULT_PATH || path.join(projectRoot, "demo-vault"),
);
const helperUrl = (process.env.BILIBILI_HELPER_URL || "http://127.0.0.1:8765").replace(/\/$/, "");
const helperStartScript = process.env.BILIBILI_HELPER_START_SCRIPT ? path.resolve(process.env.BILIBILI_HELPER_START_SCRIPT) : "";
const helperTokenPath = path.resolve(process.env.BILIBILI_HELPER_TOKEN_PATH || path.join(process.env.LOCALAPPDATA || projectRoot, "BilibiliStudyHelper", "data", "pairing-token.txt"));
const ollamaUrl = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, "");
const ollamaModel = String(process.env.OLLAMA_MODEL || "qwen3:4b").trim();
const port = Number(process.env.PORT || 43110);
const annotationRoot = path.join(vaultRoot, "90-System", "Annotations");
const masteryRoot = path.join(vaultRoot, "90-System", "Mastery");
const recommendationStatePath = path.join(projectRoot, "data", "recommendation-state.json");

const RECOMMENDATION_CATALOG = [
  { id: "sasrec", title: "Self-Attentive Sequential Recommendation", source: "arXiv", sourceType: "paper", url: "https://arxiv.org/abs/1808.09781", sourceUpdatedAt: "2018-08", summary: "用自注意力建模用户行为序列，是理解现代序列推荐的基础论文。", topics: ["推荐系统", "序列推荐", "Transformer"] },
  { id: "din", title: "Deep Interest Network for Click-Through Rate Prediction", source: "arXiv", sourceType: "paper", url: "https://arxiv.org/abs/1706.06978", sourceUpdatedAt: "2017-06", summary: "通过目标相关注意力刻画动态用户兴趣，适合补齐 CTR 建模主线。", topics: ["推荐系统", "CTR", "注意力"] },
  { id: "ple", title: "Progressive Layered Extraction for Multi-Task Learning", source: "arXiv", sourceType: "paper", url: "https://arxiv.org/abs/2007.06512", sourceUpdatedAt: "2020-07", summary: "多任务推荐中的共享与冲突建模，可与 HAMUR 的多场景建模形成方法对照。", topics: ["推荐系统", "多任务学习", "多场景"] },
  { id: "lora", title: "LoRA: Low-Rank Adaptation of Large Language Models", source: "arXiv", sourceType: "paper", url: "https://arxiv.org/abs/2106.09685", sourceUpdatedAt: "2021-06", summary: "低秩参数高效适配的经典工作，可为 Adapter Rank 与预算约束提供基础。", topics: ["低秩适配", "LLM", "Adapter"] },
  { id: "recbole", title: "RecBole 推荐系统研究框架", source: "GitHub", sourceType: "github", url: "https://github.com/RUCAIBox/RecBole", summary: "覆盖常用推荐模型、数据处理和评测流程，适合快速建立可复现实验基线。", topics: ["推荐系统", "PyTorch", "实验"] },
  { id: "torchrec", title: "TorchRec 大规模推荐系统组件", source: "GitHub", sourceType: "github", url: "https://github.com/pytorch/torchrec", summary: "PyTorch 官方推荐系统组件，重点覆盖稀疏特征、Embedding 和分布式训练。", topics: ["推荐系统", "PyTorch", "Embedding"] },
  { id: "nanogpt", title: "nanoGPT：从小型代码库理解 GPT", source: "GitHub", sourceType: "github", url: "https://github.com/karpathy/nanoGPT", summary: "以紧凑实现理解 Transformer 训练过程，适合建立可运行的 LLM 心智模型。", topics: ["LLM", "Transformer", "PyTorch"] },
  { id: "hf-course", title: "Hugging Face LLM Course", source: "Hugging Face", sourceType: "course", url: "https://huggingface.co/learn/llm-course/chapter1/1", summary: "从 Transformer 到微调与数据处理的可执行课程，可作为 LLM 工程补缺路线。", topics: ["LLM", "Transformer", "工程"] },
];

const LAYERS = {
  "00-Capture": "A",
  "10-Knowledge": "B",
  "20-Work": "C",
  "90-System": "D",
};

let indexState = {
  notes: [],
  byId: new Map(),
  edges: [],
  updatedAt: 0,
};
let annotationState = [];
let masteryState = new Map();
let rebuildTimer = null;
let rebuildRunning = false;
let rebuildQueued = false;
let helperStartPromise = null;

function posix(value) {
  return value.split(path.sep).join("/");
}

function idFromRelative(relativePath) {
  return posix(relativePath).replace(/\.md$/i, "");
}

function layerFromId(id) {
  return LAYERS[id.split("/")[0]] || "other";
}

function typeFromFrontmatter(data, id) {
  if (data.type) return String(data.type);
  const itemType = String(data.itemType || "").toLowerCase();
  const isZoteroLiterature = id.startsWith("Literature/") && Boolean(data.zoteroKey);
  if (isZoteroLiterature && !["note", "annotation", "attachment"].includes(itemType)) return "paper";
  return "note";
}

function titleFromMarkdown(content, fallback) {
  const heading = content.match(/^#\s+(.+)$/m)?.[1]?.trim();
  return heading || fallback;
}

function normalizeTags(value) {
  if (Array.isArray(value)) return value.map(String).map((item) => item.replace(/^#/, "").trim()).filter(Boolean);
  if (typeof value === "string") return value.split(/[ ,]+/).map((item) => item.replace(/^#/, "").trim()).filter(Boolean);
  return [];
}

function plainExcerpt(content) {
  return content
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!??\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, "$2 $1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_>`~-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 220);
}

function markdownHeadings(content) {
  const withoutCode = content.replace(/```[\s\S]*?```/g, "");
  return [...withoutCode.matchAll(/^(#{1,3})\s+(.+?)\s*#*$/gm)].map((match) => ({
    level: match[1].length,
    text: match[2]
      .replace(/\s+\{[^}]+\}\s*$/, "")
      .replace(/!??\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, "$2 $1")
      .replace(/[*_`~]/g, "")
      .replace(/<[^>]+>/g, "")
      .trim(),
  })).filter((heading) => heading.text).slice(0, 240);
}

function wikiTargets(content) {
  const withoutCode = content.replace(/```[\s\S]*?```/g, "");
  return [...withoutCode.matchAll(/!??\[\[([^\]]+)\]\]/g)]
    .filter((match) => !match[0].startsWith("!"))
    .map((match) => match[1].split("|")[0].split("#")[0].trim())
    .filter(Boolean);
}

async function walkMarkdown(directory) {
  const output = [];
  const entries = await fs.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === ".obsidian" || entry.name === ".trash" || entry.name === "node_modules") continue;
    const fullPath = path.join(directory, entry.name);
    if ([annotationRoot, masteryRoot].some((root) => path.resolve(fullPath) === path.resolve(root))) continue;
    if (entry.isDirectory()) output.push(...await walkMarkdown(fullPath));
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".md")) output.push(fullPath);
  }
  return output;
}

async function readIndexedNote(fullPath) {
  const relativePath = path.relative(vaultRoot, fullPath);
  const id = idFromRelative(relativePath);
  const [raw, stats] = await Promise.all([fs.readFile(fullPath, "utf8"), fs.stat(fullPath)]);
  let parsed;
  try {
    parsed = matter(raw);
  } catch {
    parsed = { data: {}, content: raw };
  }
  const fallback = path.basename(fullPath, ".md");
  const tags = [...new Set([
    ...normalizeTags(parsed.data.tags),
    ...[...parsed.content.matchAll(/(?:^|\s)#([\p{L}\p{N}_/-]+)/gu)].map((match) => match[1]),
  ])];
  return {
    id,
    path: posix(relativePath),
    title: String(parsed.data.title || titleFromMarkdown(parsed.content, fallback)),
    type: typeFromFrontmatter(parsed.data, id),
    status: String(parsed.data.status || ""),
    layer: String(parsed.data.layer || layerFromId(id)),
    tags,
    topics: [...new Set([...normalizeTags(parsed.data.topics), ...normalizeTags(parsed.data.keywords)])],
    project: String(parsed.data.project || ""),
    course: String(parsed.data.course || ""),
    sourceType: String(parsed.data.source_type || parsed.data.source || (parsed.data.zoteroKey ? "zotero" : "")),
    difficulty: String(parsed.data.difficulty || ""),
    importance: String(parsed.data.importance || ""),
    collection: String(parsed.data.source_collection || parsed.data.collection || ""),
    mastery: masteryState.get(id)?.mastery || "unlearned",
    masteryEvidence: masteryState.get(id)?.evidence || [],
    masteryUpdated: masteryState.get(id)?.updated || "",
    reviewAt: masteryState.get(id)?.reviewAt || "",
    headings: markdownHeadings(parsed.content),
    excerpt: plainExcerpt(parsed.content),
    links: wikiTargets(parsed.content),
    modifiedAt: stats.mtimeMs,
    createdAt: stats.birthtimeMs,
    size: stats.size,
    content: parsed.content,
    frontmatter: parsed.data,
  };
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

function cleanAnnotation(raw, existing = {}) {
  const colors = new Set(["yellow", "green", "blue", "red"]);
  const now = new Date().toISOString();
  return {
    id: existing.id || crypto.randomUUID(),
    sourceId: String(raw.sourceId ?? existing.sourceId ?? "").trim().slice(0, 500),
    sourcePath: String(raw.sourcePath ?? existing.sourcePath ?? "").trim().slice(0, 600),
    sourceTitle: String(raw.sourceTitle ?? existing.sourceTitle ?? "").trim().slice(0, 300),
    exact: String(raw.exact ?? existing.exact ?? "").trim().slice(0, 12000),
    prefix: String(raw.prefix ?? existing.prefix ?? "").slice(-180),
    suffix: String(raw.suffix ?? existing.suffix ?? "").slice(0, 180),
    heading: String(raw.heading ?? existing.heading ?? "").trim().slice(0, 300),
    color: colors.has(raw.color) ? raw.color : existing.color || "yellow",
    comment: String(raw.comment ?? existing.comment ?? "").trim().slice(0, 30000),
    project: String(raw.project ?? existing.project ?? "").trim().slice(0, 200),
    status: raw.status === "organized" || raw.status === "open" ? raw.status : existing.status === "organized" ? "organized" : "open",
    created: existing.created || now,
    updated: raw.updated ? String(raw.updated) : now,
  };
}

function annotationMarkdown(annotation) {
  const metadata = {
    type: "annotation",
    source_id: annotation.sourceId,
    source_path: annotation.sourcePath,
    source_title: annotation.sourceTitle,
    heading: annotation.heading,
    color: annotation.color,
    project: annotation.project,
    status: annotation.status,
    exact: annotation.exact,
    prefix: annotation.prefix,
    suffix: annotation.suffix,
    created: annotation.created,
    updated: annotation.updated,
  };
  const quote = annotation.exact.split("\n").map((line) => `> ${line}`).join("\n");
  return matter.stringify(`## 原文\n\n${quote}\n\n## 批注\n\n${annotation.comment || "（仅高亮，暂无批注）"}\n`, metadata);
}

function masteryMarkdown(record) {
  return matter.stringify("这条记录由知识索引生成，只保存学习进度，不修改原文章。\n", {
    type: "mastery-record",
    layer: "D",
    source_id: record.sourceId,
    source_title: record.sourceTitle,
    mastery: record.mastery,
    evidence: record.evidence,
    review_at: record.reviewAt || "",
    updated: record.updated,
  });
}

async function rebuildMastery() {
  if (!existsSync(masteryRoot)) {
    masteryState = new Map();
    return;
  }
  const files = (await fs.readdir(masteryRoot, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"));
  const records = new Map();
  for (const entry of files) {
    try {
      const parsed = matter(await fs.readFile(path.join(masteryRoot, entry.name), "utf8"));
      const sourceId = String(parsed.data.source_id || "");
      const validStates = new Set(["unlearned", "learning", "review", "mastered"]);
      const legacyState = String(parsed.data.mastery || "");
      const mastery = validStates.has(legacyState) ? legacyState : legacyState === "mastered" ? "mastered" : "unlearned";
      const evidence = Array.isArray(parsed.data.evidence)
        ? parsed.data.evidence.filter((item) => item && ["summary", "exercise", "reproduction"].includes(String(item.type))).map((item) => ({
          type: String(item.type),
          noteId: String(item.noteId || "").slice(0, 500),
          label: String(item.label || "").slice(0, 300),
        }))
        : [];
      if (sourceId) records.set(sourceId, { mastery, evidence, reviewAt: String(parsed.data.review_at || ""), updated: String(parsed.data.updated || "") });
    } catch (error) {
      console.warn(`Skipped unreadable mastery record: ${entry.name}`, error.message);
    }
  }
  masteryState = records;
}

async function rebuildAnnotations() {
  if (!existsSync(annotationRoot)) {
    annotationState = [];
    return;
  }
  const files = (await fs.readdir(annotationRoot, { withFileTypes: true }))
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"));
  const annotations = [];
  for (const entry of files) {
    try {
      const raw = await fs.readFile(path.join(annotationRoot, entry.name), "utf8");
      const parsed = matter(raw);
      annotations.push(cleanAnnotation({
        sourceId: parsed.data.source_id,
        sourcePath: parsed.data.source_path,
        sourceTitle: parsed.data.source_title,
        exact: parsed.data.exact,
        prefix: parsed.data.prefix,
        suffix: parsed.data.suffix,
        heading: parsed.data.heading,
        color: parsed.data.color,
        project: parsed.data.project,
        status: parsed.data.status,
        updated: parsed.data.updated,
        comment: parsed.content.match(/## 批注\s+([\s\S]*)$/)?.[1]?.replace("（仅高亮，暂无批注）", "").trim() || "",
      }, {
        id: path.basename(entry.name, ".md"),
        created: String(parsed.data.created || ""),
        updated: String(parsed.data.updated || ""),
        status: String(parsed.data.status || "open"),
        color: String(parsed.data.color || "yellow"),
      }));
    } catch (error) {
      console.warn(`Skipped unreadable annotation: ${entry.name}`, error.message);
    }
  }
  annotationState = annotations.sort((a, b) => b.updated.localeCompare(a.updated));
}

function resolveLink(source, target, directMap, basenameMap) {
  const normalized = target.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\.md$/i, "");
  if (directMap.has(normalized.toLowerCase())) return directMap.get(normalized.toLowerCase());
  if (target.startsWith(".")) {
    const relative = path.posix.normalize(path.posix.join(path.posix.dirname(source.id), normalized));
    if (directMap.has(relative.toLowerCase())) return directMap.get(relative.toLowerCase());
  }
  const base = path.posix.basename(normalized).toLowerCase();
  const candidates = basenameMap.get(base) || [];
  return candidates.length === 1 ? candidates[0] : null;
}

async function rebuildIndex() {
  const paths = await walkMarkdown(vaultRoot);
  const notes = [];
  let cursor = 0;
  const workers = Array.from({ length: Math.min(12, paths.length) }, async () => {
    while (cursor < paths.length) {
      const filePath = paths[cursor++];
      try {
        notes.push(await readIndexedNote(filePath));
      } catch (error) {
        console.warn(`Skipped unreadable note: ${filePath}`, error.message);
      }
    }
  });
  await Promise.all(workers);
  const directMap = new Map(notes.map((note) => [note.id.toLowerCase(), note]));
  const basenameMap = new Map();
  for (const note of notes) {
    const key = path.posix.basename(note.id).toLowerCase();
    basenameMap.set(key, [...(basenameMap.get(key) || []), note]);
  }
  const edgeKeys = new Set();
  const edges = [];
  for (const note of notes) {
    for (const target of note.links) {
      const resolved = resolveLink(note, target, directMap, basenameMap);
      if (!resolved || resolved.id === note.id) continue;
      const key = `${note.id}\u0000${resolved.id}`;
      if (edgeKeys.has(key)) continue;
      edgeKeys.add(key);
      edges.push({ id: crypto.createHash("sha1").update(key).digest("hex").slice(0, 16), source: note.id, target: resolved.id, kind: "wiki" });
    }
  }
  const inbound = new Map();
  const outbound = new Map();
  for (const edge of edges) {
    inbound.set(edge.target, (inbound.get(edge.target) || 0) + 1);
    outbound.set(edge.source, (outbound.get(edge.source) || 0) + 1);
  }
  for (const note of notes) {
    note.inbound = inbound.get(note.id) || 0;
    note.outbound = outbound.get(note.id) || 0;
    note.degree = note.inbound + note.outbound;
  }
  notes.sort((a, b) => b.modifiedAt - a.modifiedAt || a.id.localeCompare(b.id, "zh-CN", { numeric: true }));
  indexState = { notes, byId: new Map(notes.map((note) => [note.id, note])), edges, updatedAt: Date.now() };
  console.log(`Indexed ${notes.length} notes and ${edges.length} links`);
}

async function runScheduledRebuild() {
  if (rebuildRunning) {
    rebuildQueued = true;
    return;
  }
  rebuildRunning = true;
  try {
    do {
      rebuildQueued = false;
      await rebuildMastery();
      await Promise.all([rebuildIndex(), rebuildAnnotations()]);
    } while (rebuildQueued);
  } catch (error) {
    console.error(error);
  } finally {
    rebuildRunning = false;
  }
}

function scheduleRebuild() {
  rebuildQueued = true;
  clearTimeout(rebuildTimer);
  rebuildTimer = setTimeout(runScheduledRebuild, 250);
}

function publicNote(note, includeContent = false) {
  const { links, ...rest } = note;
  if (!includeContent) {
    const { content, frontmatter, ...summary } = rest;
    return summary;
  }
  return rest;
}

function graphFor({ focus = "", depth = 1, layer = "all", query = "" }) {
  let allowedIds = new Set(indexState.notes.map((note) => note.id));
  if (focus && indexState.byId.has(focus)) {
    allowedIds = new Set([focus]);
    let frontier = new Set([focus]);
    for (let step = 0; step < Math.max(1, Math.min(3, Number(depth) || 1)); step += 1) {
      const next = new Set();
      for (const edge of indexState.edges) {
        if (frontier.has(edge.source)) next.add(edge.target);
        if (frontier.has(edge.target)) next.add(edge.source);
      }
      for (const id of next) allowedIds.add(id);
      frontier = next;
    }
  }
  const normalizedQuery = query.trim().toLowerCase();
  const candidates = indexState.notes.filter((note) => {
    if (!allowedIds.has(note.id)) return false;
    if (layer !== "all" && note.layer !== layer) return false;
    if (!normalizedQuery) return true;
    return `${note.title} ${note.id} ${note.tags.join(" ")}`.toLowerCase().includes(normalizedQuery);
  });
  const maxNodes = focus ? 10000 : 5000;
  const nodes = candidates.length > maxNodes
    ? [...candidates].sort((left, right) => right.degree - left.degree).slice(0, maxNodes)
    : candidates;
  const nodeIds = new Set(nodes.map((note) => note.id));
  const edges = indexState.edges.filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target));
  return {
    nodes: nodes.map((note) => ({
      id: note.id,
      label: note.title,
      layer: note.layer,
      type: note.type,
      path: note.path,
      degree: note.degree,
      status: note.status,
      tags: note.tags,
      mastery: note.mastery,
      project: note.project,
      sourceType: note.sourceType,
    })),
    edges,
    totalNodes: candidates.length,
    truncated: candidates.length > nodes.length,
  };
}

function ensureInsideVault(targetPath) {
  const resolved = path.resolve(targetPath);
  const relative = path.relative(vaultRoot, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error("目标路径不在 Obsidian Vault 内");
  return resolved;
}

function safeFilename(value) {
  const cleaned = value.normalize("NFKC").replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/\s+/g, " ").trim().slice(0, 72);
  return cleaned || "未命名素材";
}

async function captureNote({ title, content, sourceUrl, sourceType }) {
  const captureRoot = ensureInsideVault(path.join(vaultRoot, "00-Capture", "Web-Inbox"));
  await fs.mkdir(captureRoot, { recursive: true });
  const now = new Date();
  const stamp = now.toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const base = `${stamp}-${safeFilename(title)}`;
  let target = path.join(captureRoot, `${base}.md`);
  let suffix = 2;
  while (existsSync(target)) target = path.join(captureRoot, `${base}-${suffix++}.md`);
  const metadata = {
    title,
    type: "raw-material",
    layer: "A",
    status: "inbox",
    source: sourceType || "manual",
    source_url: sourceUrl || "",
    created: now.toISOString(),
  };
  const body = `${content.trim()}\n\n## 待处理\n\n- [ ] 核对来源\n- [ ] 提炼候选知识笔记\n`;
  const markdown = matter.stringify(body, metadata);
  await writeAtomic(target, markdown);
  await rebuildIndex();
  return indexState.notes.find((note) => note.path === posix(path.relative(vaultRoot, target)));
}

async function updateCaptureDecision(note, status, refinedTo = "") {
  const target = ensureInsideVault(path.join(vaultRoot, note.path));
  const raw = await fs.readFile(target, "utf8");
  const parsed = matter(raw);
  const metadata = {
    ...parsed.data,
    status,
    processed_at: new Date().toISOString(),
    ...(refinedTo ? { refined_to: refinedTo } : {}),
  };
  await writeAtomic(target, matter.stringify(parsed.content, metadata));
}

function refinementRequest(note) {
  const source = note.content.trim().slice(0, 18000);
  if (source.length < 80 || /^原始链接：\s*https?:\/\/\S+\s*(?:## 待处理[\s\S]*)?$/i.test(source)) {
    throw new Error("这条素材只有链接或内容太少，先打开原文补充摘录，再生成知识笔记");
  }
  return {
    model: ollamaModel,
    messages: [
      {
        role: "system",
        content: "你负责把个人知识库的原始素材提炼成可学习、可复用的中文知识笔记草稿。用户有物理本科背景，正在学习机器学习、深度学习、LLM、PyTorch 与推荐系统。只能依据素材，不得补造事实。保留重要公式、条件、方法步骤和适用边界。输出应帮助用户理解纯 AI 研究问题，而不是强行联系物理。",
      },
      {
        role: "user",
        content: `请提炼以下 A 层原始素材。标题：${note.title}\n\n${source}`,
      },
    ],
    format: {
      type: "object",
      properties: {
        title: { type: "string" },
        summary: { type: "string" },
        keyPoints: { type: "array", items: { type: "string" } },
        keywords: { type: "array", items: { type: "string" } },
        questions: { type: "array", items: { type: "string" } },
      },
      required: ["title", "summary", "keyPoints", "keywords", "questions"],
      additionalProperties: false,
    },
    stream: false,
    think: false,
    keep_alive: "30m",
    options: { temperature: 0.15, num_predict: 1800, num_ctx: 8192 },
  };
}

async function refineCapture(note) {
  const body = JSON.stringify(refinementRequest(note));
  const upstream = await ollamaFetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body,
  }, 120000);
  const payload = await upstream.json().catch(() => ({}));
  if (!upstream.ok) throw new Error(payload.error || `Ollama HTTP ${upstream.status}`);
  const raw = String(payload?.message?.content || "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  let draft;
  try {
    draft = JSON.parse(raw);
  } catch {
    throw new Error("本地 AI 没有生成可用的知识笔记，请重试");
  }
  const title = String(draft.title || note.title).trim().slice(0, 160) || note.title;
  const summary = String(draft.summary || "").trim().slice(0, 5000);
  const keyPoints = (Array.isArray(draft.keyPoints) ? draft.keyPoints : []).map(String).map((item) => item.trim()).filter(Boolean).slice(0, 12);
  const keywords = (Array.isArray(draft.keywords) ? draft.keywords : []).map(String).map((item) => item.trim()).filter(Boolean).slice(0, 12);
  const questions = (Array.isArray(draft.questions) ? draft.questions : []).map(String).map((item) => item.trim()).filter(Boolean).slice(0, 8);
  if (!summary || keyPoints.length < 2) throw new Error("素材信息不足，暂时无法生成可靠的知识笔记");

  const knowledgeRoot = ensureInsideVault(path.join(vaultRoot, "10-Knowledge", "Inbox"));
  await fs.mkdir(knowledgeRoot, { recursive: true });
  let target = path.join(knowledgeRoot, `${safeFilename(title)}.md`);
  let suffix = 2;
  while (existsSync(target)) target = path.join(knowledgeRoot, `${safeFilename(title)}-${suffix++}.md`);
  const now = new Date().toISOString();
  const content = [
    `> 来源：[[${note.id}|${note.title}]]`,
    "",
    "## 核心摘要",
    "",
    summary,
    "",
    "## 关键知识点",
    "",
    ...keyPoints.map((item) => `- ${item}`),
    "",
    "## 继续追问",
    "",
    ...(questions.length ? questions.map((item) => `- [ ] ${item}`) : ["- [ ] 这条知识可以连接到哪些已有笔记？"]),
    "",
    "## 人工核对",
    "",
    "- [ ] 对照原素材检查事实与公式",
    "- [ ] 补充自己的理解或例子",
    "- [ ] 确认后将学习状态改为“学习中”",
    "",
  ].join("\n");
  const metadata = {
    title,
    type: "knowledge-note",
    layer: "B",
    status: "draft",
    source_id: note.id,
    source_type: note.sourceType || "capture",
    topics: keywords,
    created: now,
    generated_by: `ollama/${ollamaModel}`,
    human_review_required: true,
  };
  await writeAtomic(target, matter.stringify(content, metadata));
  const refinedId = idFromRelative(path.relative(vaultRoot, target));
  await updateCaptureDecision(note, "refined", refinedId);
  await rebuildIndex();
  return indexState.byId.get(refinedId);
}

async function readRecommendationState() {
  try {
    return JSON.parse(await fs.readFile(recommendationStatePath, "utf8"));
  } catch {
    return {};
  }
}

async function saveRecommendationState(state) {
  await writeAtomic(recommendationStatePath, `${JSON.stringify(state, null, 2)}\n`);
}

function recommendationScore(item) {
  const topicWords = item.topics.map((topic) => topic.toLowerCase());
  const related = indexState.notes.map((note) => {
    const haystack = `${note.title} ${note.id} ${note.tags.join(" ")} ${note.topics.join(" ")} ${note.excerpt}`.toLowerCase();
    const matches = topicWords.filter((topic) => haystack.includes(topic)).length;
    const focusBoost = /tailrank|hamur|赵翔宇|zhao/i.test(haystack) ? 1 : 0;
    return { note, score: matches * 3 + focusBoost };
  }).filter((entry) => entry.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
  const matchScore = related.reduce((sum, entry) => sum + entry.score, 0);
  const matchedTopics = item.topics.filter((topic) => related.some(({ note }) => `${note.title} ${note.id} ${note.tags.join(" ")} ${note.topics.join(" ")} ${note.excerpt}`.toLowerCase().includes(topic.toLowerCase())));
  const relevanceLabel = matchScore >= 12 ? "高度相关" : matchScore > 0 ? "相关" : "补充基础";
  const alreadyCovered = indexState.notes.some((note) => `${note.title} ${note.excerpt}`.toLowerCase().includes(item.title.toLowerCase()));
  const reason = related[0]
    ? `与你的《${related[0].note.title}》及 ${item.topics.slice(0, 2).join("、")} 方向相关。`
    : `用于补齐 ${item.topics.slice(0, 2).join("、")} 的基础知识。`;
  const relationship = related[0]
    ? `可作为《${related[0].note.title}》的${matchedTopics.length > 1 ? "方法对照与延伸阅读" : "补充阅读"}。`
    : `当前库中缺少直接关联笔记，适合作为 ${item.topics[0]} 的入口材料。`;
  return {
    ...item,
    reason,
    relatedNotes: related.map(({ note }) => ({ id: note.id, title: note.title })),
    relevanceLabel,
    noveltyLabel: alreadyCovered ? "已有基础" : "新方向",
    matchedTopics,
    relationship,
    matchScore,
  };
}

async function readHelperToken() {
  try {
    return (await fs.readFile(helperTokenPath, "utf8")).trim();
  } catch {
    return "";
  }
}

async function helperFetch(endpoint, options = {}, token = "", timeout = 5000) {
  const headers = { ...(options.headers || {}) };
  const authToken = token || await readHelperToken();
  if (authToken) headers.Authorization = `Bearer ${authToken}`;
  const response = await fetch(`${helperUrl}${endpoint}`, { ...options, headers, signal: AbortSignal.timeout(timeout) });
  const payload = await response.json().catch(() => ({ ok: false, error: `本地助手返回 HTTP ${response.status}` }));
  if (!response.ok) throw new Error(payload.error || `本地助手返回 HTTP ${response.status}`);
  return payload;
}

async function ensureHelperRunning() {
  try {
    const health = await helperFetch("/health", {}, "", 1800);
    if (health.ok) return health;
  } catch {}
  if (helperStartPromise) return helperStartPromise;
  if (!existsSync(helperStartScript)) throw new Error("没有找到本地语音识别组件，请重新安装 Bilibili Study Helper");
  helperStartPromise = new Promise((resolve, reject) => {
    const child = spawn("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", helperStartScript], {
      cwd: path.dirname(helperStartScript),
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("语音识别组件启动超时，请点击重试"));
    }, 20000);
    child.stderr.on("data", (chunk) => { stderr += String(chunk); });
    child.once("error", (error) => { clearTimeout(timer); reject(error); });
    child.once("exit", async (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(stderr.trim() || `语音识别组件启动失败（${code}）`));
      try {
        resolve(await helperFetch("/health", {}, "", 3500));
      } catch (error) {
        reject(error);
      }
    });
  }).finally(() => { helperStartPromise = null; });
  return helperStartPromise;
}

function ollamaMessages(rawHistory) {
  return (Array.isArray(rawHistory) ? rawHistory : [])
    .filter((message) => message && (message.role === "user" || message.role === "assistant"))
    .slice(-6)
    .map((message) => ({
      role: message.role,
      content: String(message.content || "").trim().slice(0, 1200),
    }))
    .filter((message) => message.content);
}

function ollamaChatRequest(raw) {
  const title = String(raw.title || "").trim().slice(0, 300);
  const selection = String(raw.selection || "").trim().slice(0, 4000);
  const context = String(raw.context || "").trim().slice(0, 6000);
  const question = String(raw.question || "").trim().slice(0, 1200);
  if (!selection) throw new Error("请先选择需要询问的原文");
  if (!question) throw new Error("请输入你的问题");
  const reference = [
    "当前阅读参考：",
    title ? `文章：${title}` : "",
    `选中段落：${selection}`,
    context ? `邻近上下文：${context}` : "",
    "回答时结合这份参考和最近对话；必须回答最后一条用户消息。追问时只补充新信息，不要重复上一轮回答，也不要要求用户重复背景。",
  ].filter(Boolean).join("\n");
  return {
    model: ollamaModel,
    messages: [
      {
        role: "system",
        content: "你是耐心、严谨的中文 AI 学习助教，面向有物理本科背景、正在系统学习机器学习、深度学习、LLM 与 PyTorch 的学生。只回答消息列表中最后一条用户问题，不展示内部思考过程，也不要大段复述问题或原文。explanation 必须是可直接展示给用户的成品讲解，第一句直接给出核心结论；严禁出现‘用户要求’‘我需要’‘根据参考材料’‘可以这样回答’‘回答应当’等元叙述。默认提供充分解释：分步骤说明关键概念、因果关系和必要的符号；适合时加入直观例子、公式、伪代码或与选中原文的对应关系；最后指出常见误区或理解边界。技术内容必须检查公式、张量维度和数值例子是否自洽，不要编造阈值、实验数据或适用范围；假设不成立或信息不足时要明确说明。除非问题非常简单，正文至少 500 个中文字，通常写 4 到 8 个短段落。追问应承接最近对话并补充新信息，避免机械重复上一轮答案。另给一句可直接贴在原文旁的注释总结。",
      },
      { role: "system", content: reference },
      ...ollamaMessages(raw.history),
      { role: "user", content: `请直接给出可供我阅读的最终答案，不要描述你准备如何回答。请详细解释这个最新问题：${question}` },
    ],
    format: {
      type: "object",
      properties: {
        explanation: { type: "string", description: "可直接展示给用户的详细成品讲解，通常不少于 500 个中文字；不含写作计划或思考过程；包含核心结论、分步解释、必要例子以及易错点，使用清晰的短段落" },
        summary: { type: "string", description: "可贴在原文旁的一句独立结论，不代替详细回答" },
      },
      required: ["explanation", "summary"],
      additionalProperties: false,
    },
    stream: false,
    think: true,
    keep_alive: "30m",
    options: { temperature: 0.2, num_predict: 4096, num_ctx: 8192 },
  };
}

function ollamaAnswer(payload, question = "") {
  const raw = String(payload?.message?.content || "").trim();
  if (!raw) throw new Error("本地模型没有返回文字");
  try {
    const parsed = JSON.parse(raw);
    const answer = String(parsed.explanation || "").trim();
    const summary = String(parsed.summary || "").trim();
    const compactAnswer = answer.replace(/\s|\/no_think/gi, "");
    const compactQuestion = String(question).replace(/\s|\/no_think/gi, "");
    const leakedReasoning = /用户(?:最新)?(?:问题|问的是|要求)|我需要|根据(?:提供|参考)(?:的|材料|上下文)|可以这样(?:回答|设计)|回答应当|需要(?:从|简明|直接)?回答|注意用户要求|不展示思考|消息列表|与原文中|相呼应/.test(answer);
    if (summary && (!answer || compactAnswer === compactQuestion || leakedReasoning)) return { answer: summary, summary: "" };
    if (answer) return { answer, summary: summary === answer ? "" : summary };
  } catch {}
  return { answer: raw, summary: "" };
}

async function ollamaFetch(endpoint, options = {}, timeout = 60000) {
  const target = new URL(`${ollamaUrl}${endpoint}`);
  if (target.protocol !== "http:" || !["127.0.0.1", "localhost", "::1"].includes(target.hostname)) {
    throw new Error("Ollama 地址必须指向本机");
  }
  return fetch(target, { ...options, signal: AbortSignal.timeout(timeout) });
}

function parseBilibiliUrl(value) {
  const bvid = String(value).match(/BV[0-9A-Za-z]{10}/)?.[0];
  if (!bvid) throw new Error("没有从链接中识别到有效的 BV 号");
  let page = 1;
  try {
    page = Math.max(1, Number(new URL(value).searchParams.get("p")) || 1);
  } catch {}
  return { bvid, page };
}

async function resolveBilibiliVideo(url) {
  const { bvid, page } = parseBilibiliUrl(url);
  const response = await fetch(`https://api.bilibili.com/x/web-interface/view?bvid=${bvid}`, {
    headers: { "User-Agent": "Mozilla/5.0 ObsidianCompanion/0.1" },
    signal: AbortSignal.timeout(10000),
  });
  const payload = await response.json();
  if (!response.ok || payload.code !== 0) throw new Error(payload.message || "无法读取 B站视频信息");
  const part = payload.data.pages?.[page - 1];
  if (!part?.cid) throw new Error(`视频没有第 ${page} 个分P`);
  return { bvid, page, cid: String(part.cid), title: payload.data.title || bvid, partTitle: part.part || `P${page}` };
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));

app.get("/api/status", (request, response) => {
  const layerCounts = Object.fromEntries(["A", "B", "C", "D"].map((layer) => [layer, indexState.notes.filter((note) => note.layer === layer).length]));
  response.json({
    ok: true,
    vaultPath: vaultRoot,
    notes: indexState.notes.length,
    edges: indexState.edges.length,
    orphans: indexState.notes.filter((note) => note.degree === 0).length,
    layerCounts,
    annotations: annotationState.length,
    pendingAnnotations: annotationState.filter((annotation) => annotation.status === "open").length,
    updatedAt: indexState.updatedAt,
  });
});

app.get("/api/notes", (request, response) => {
  const query = String(request.query.query || "").trim().toLowerCase();
  const layer = String(request.query.layer || "all");
  const limit = Math.max(1, Math.min(5000, Number(request.query.limit) || 200));
  const notes = indexState.notes.filter((note) => {
    if (layer !== "all" && note.layer !== layer) return false;
    if (!query) return true;
    return `${note.title} ${note.id} ${note.tags.join(" ")} ${note.excerpt}`.toLowerCase().includes(query);
  }).slice(0, limit);
  response.json({ notes: notes.map((note) => publicNote(note)) });
});

app.get("/api/note", (request, response) => {
  const id = String(request.query.id || "");
  const note = indexState.byId.get(id);
  if (!note) return response.status(404).json({ error: "没有找到这篇笔记" });
  const incoming = indexState.edges.filter((edge) => edge.target === id).map((edge) => publicNote(indexState.byId.get(edge.source)));
  const outgoing = indexState.edges.filter((edge) => edge.source === id).map((edge) => publicNote(indexState.byId.get(edge.target)));
  response.json({ note: publicNote(note, true), incoming, outgoing });
});

app.put("/api/note/mastery", async (request, response, next) => {
  try {
    const id = String(request.body.id || "");
    const mastery = String(request.body.mastery || "");
    const note = indexState.byId.get(id);
    if (!note) throw new Error("没有找到这篇笔记");
    if (!(note.layer === "B" || note.layer === "C" || note.collection === "ai-agent-book")) throw new Error("这篇内容不属于知识索引");
    if (!["unlearned", "learning", "review", "mastered"].includes(mastery)) throw new Error("不支持的学习状态");
    const evidence = Array.isArray(request.body.evidence)
      ? request.body.evidence.filter((item) => item && ["summary", "exercise", "reproduction"].includes(String(item.type))).slice(0, 12).map((item) => ({
        type: String(item.type),
        noteId: String(item.noteId || "").trim().slice(0, 500),
        label: String(item.label || "").trim().slice(0, 300),
      }))
      : masteryState.get(id)?.evidence || [];
    const record = { sourceId: note.id, sourceTitle: note.title, mastery, evidence, reviewAt: String(request.body.reviewAt || "").slice(0, 40), updated: new Date().toISOString() };
    const filename = `${crypto.createHash("sha256").update(note.id).digest("hex").slice(0, 24)}.md`;
    const target = ensureInsideVault(path.join(masteryRoot, filename));
    if (mastery === "unlearned" && !evidence.length && !record.reviewAt) {
      if (existsSync(target)) await fs.unlink(target);
    } else await writeAtomic(target, masteryMarkdown(record));
    await rebuildMastery();
    await rebuildIndex();
    response.json({ ok: true, note: publicNote(indexState.byId.get(id)) });
  } catch (error) {
    next(error);
  }
});

app.get("/api/asset", async (request, response, next) => {
  try {
    const relativePath = String(request.query.path || "").replace(/\\/g, "/");
    if (!relativePath) throw new Error("缺少资源路径");
    const target = ensureInsideVault(path.join(vaultRoot, relativePath));
    if (!/\.(?:png|jpe?g|webp|gif|svg|pdf|txt|csv|json|ya?ml|docx?|xlsx?|pptx?|zip)$/i.test(target)) throw new Error("不支持读取这种资源");
    const stats = await fs.stat(target);
    if (!stats.isFile()) throw new Error("资源不是文件");
    response.setHeader("Cache-Control", "private, max-age=3600");
    response.setHeader("X-Content-Type-Options", "nosniff");
    response.sendFile(target);
  } catch (error) {
    next(error);
  }
});

app.get("/api/annotations", (request, response) => {
  const sourceId = String(request.query.sourceId || "");
  const annotations = sourceId ? annotationState.filter((annotation) => annotation.sourceId === sourceId) : annotationState;
  response.json({ annotations });
});

app.post("/api/annotations", async (request, response, next) => {
  try {
    const annotation = cleanAnnotation(request.body);
    if (!annotation.sourceId || !indexState.byId.has(annotation.sourceId)) throw new Error("批注对应的笔记不存在");
    if (!annotation.exact) throw new Error("请先选择需要高亮的文字");
    const target = ensureInsideVault(path.join(annotationRoot, `${annotation.id}.md`));
    await writeAtomic(target, annotationMarkdown(annotation));
    await rebuildAnnotations();
    response.status(201).json({ ok: true, annotation });
  } catch (error) {
    next(error);
  }
});

app.put("/api/annotations/:id", async (request, response, next) => {
  try {
    const current = annotationState.find((annotation) => annotation.id === request.params.id);
    if (!current) throw new Error("没有找到这条批注");
    const annotation = cleanAnnotation(request.body, current);
    const target = ensureInsideVault(path.join(annotationRoot, `${current.id}.md`));
    await writeAtomic(target, annotationMarkdown(annotation));
    await rebuildAnnotations();
    response.json({ ok: true, annotation });
  } catch (error) {
    next(error);
  }
});

app.delete("/api/annotations/:id", async (request, response, next) => {
  try {
    const current = annotationState.find((annotation) => annotation.id === request.params.id);
    if (!current) throw new Error("没有找到这条批注");
    const target = ensureInsideVault(path.join(annotationRoot, `${current.id}.md`));
    await fs.unlink(target);
    await rebuildAnnotations();
    response.json({ ok: true });
  } catch (error) {
    next(error);
  }
});

app.get("/api/recommendations", async (request, response, next) => {
  try {
    const state = await readRecommendationState();
    const recommendations = RECOMMENDATION_CATALOG
      .filter((item) => !["dismiss", "collected"].includes(state[item.id]?.action))
      .map((item) => ({ ...recommendationScore(item), state: state[item.id]?.action === "later" ? "later" : "new" }))
      .sort((left, right) => Number(right.state === "later") - Number(left.state === "later") || right.matchScore - left.matchScore)
      .map(({ matchScore, ...item }) => item);
    response.json({ recommendations });
  } catch (error) {
    next(error);
  }
});

app.post("/api/recommendations/:id", async (request, response, next) => {
  try {
    const item = RECOMMENDATION_CATALOG.find((candidate) => candidate.id === request.params.id);
    if (!item) throw new Error("没有找到这条推荐");
    const action = String(request.body.action || "");
    if (!["collect", "later", "dismiss"].includes(action)) throw new Error("不支持的推荐操作");
    const state = await readRecommendationState();
    let note;
    if (action === "collect") {
      const scored = recommendationScore(item);
      note = await captureNote({
        title: item.title,
        content: `## 内容摘要\n\n${item.summary}\n\n## 推荐理由\n\n${scored.reason}\n\n## 相关主题\n\n${item.topics.map((topic) => `- ${topic}`).join("\n")}\n\n原始链接：${item.url}`,
        sourceUrl: item.url,
        sourceType: item.source.toLowerCase(),
      });
    }
    state[item.id] = { action: action === "collect" ? "collected" : action, updatedAt: new Date().toISOString() };
    await saveRecommendationState(state);
    response.json({ ok: true, note: note ? publicNote(note) : undefined });
  } catch (error) {
    next(error);
  }
});

app.get("/api/graph", (request, response) => {
  response.json(graphFor({
    focus: String(request.query.focus || ""),
    depth: Number(request.query.depth || 1),
    layer: String(request.query.layer || "all"),
    query: String(request.query.query || ""),
  }));
});

app.post("/api/capture", async (request, response, next) => {
  try {
    const title = String(request.body.title || "").trim().slice(0, 160);
    const content = String(request.body.content || "").trim().slice(0, 500000);
    const sourceUrl = String(request.body.sourceUrl || "").trim().slice(0, 2000);
    const sourceType = String(request.body.sourceType || "manual").trim().slice(0, 40);
    if (!title) throw new Error("请填写标题");
    if (!content && !sourceUrl) throw new Error("请粘贴链接或输入内容");
    const body = content || `原始链接：${sourceUrl}`;
    const note = await captureNote({ title, content: body, sourceUrl, sourceType });
    response.status(201).json({ ok: true, note: publicNote(note) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/capture/decision", async (request, response, next) => {
  try {
    const id = String(request.body.id || "");
    const action = String(request.body.action || "");
    const note = indexState.byId.get(id);
    if (!note || note.layer !== "A") throw new Error("没有找到这条 A 层素材");
    if (!["keep", "refine"].includes(action)) throw new Error("不支持的处理方式");
    if (action === "keep") {
      await updateCaptureDecision(note, "kept");
      await rebuildIndex();
      return response.json({ ok: true, source: publicNote(indexState.byId.get(id)) });
    }
    const refined = await refineCapture(note);
    response.json({ ok: true, source: publicNote(indexState.byId.get(id)), note: publicNote(refined) });
  } catch (error) {
    next(error);
  }
});

app.post("/api/language-learning/sync", async (request, response, next) => {
  try {
    const items = Array.isArray(request.body.items) ? request.body.items : [];
    if (items.length > 5000) throw new Error("一次最多同步 5000 条学习记录");
    const result = await syncLanguageLearning({ vaultRoot, rawItems: items });
    await rebuildIndex();
    response.json({ ok: true, ...result });
  } catch (error) {
    next(error);
  }
});

app.get("/api/helper/health", async (request, response) => {
  try {
    const payload = await helperFetch("/health", {}, String(request.headers["x-helper-token"] || ""), 3000);
    response.json(payload);
  } catch (error) {
    response.status(503).json({ ok: false, error: "B站本地助手未运行", detail: error.message });
  }
});

app.post("/api/helper/start", async (request, response) => {
  try {
    const health = await ensureHelperRunning();
    response.json({ ok: true, health });
  } catch (error) {
    response.status(503).json({ ok: false, error: error.message || "语音识别组件启动失败" });
  }
});

app.get("/api/ollama/status", async (request, response) => {
  try {
    const upstream = await ollamaFetch("/api/tags", {}, 2500);
    if (!upstream.ok) throw new Error(`Ollama HTTP ${upstream.status}`);
    const payload = await upstream.json();
    const models = (Array.isArray(payload.models) ? payload.models : []).map((model) => String(model.name || ""));
    response.json({ ok: true, available: models.some((name) => name === ollamaModel || name.startsWith(`${ollamaModel}:`)), model: ollamaModel });
  } catch (error) {
    response.json({ ok: true, available: false, model: ollamaModel, error: error.message });
  }
});

app.post("/api/ollama/chat", async (request, response) => {
  try {
    const body = JSON.stringify(ollamaChatRequest(request.body || {}));
    const upstream = await ollamaFetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
    }, 120000);
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) throw new Error(payload.error || `Ollama HTTP ${upstream.status}`);
    response.json({ ok: true, model: ollamaModel, ...ollamaAnswer(payload, request.body?.question) });
  } catch (error) {
    const unavailable = error.name === "TimeoutError" || /fetch failed|ECONNREFUSED|Ollama HTTP/i.test(error.message);
    response.status(unavailable ? 503 : 400).json({ ok: false, error: unavailable ? "本地 Ollama 暂时不可用，请确认它已经启动" : error.message });
  }
});

app.post("/api/helper/jobs", async (request, response, next) => {
  try {
    await ensureHelperRunning();
    const video = await resolveBilibiliVideo(String(request.body.url || ""));
    const sourceHash = crypto.createHash("sha256").update(`audio:${video.bvid}:${video.cid}`).digest("hex");
    const generationId = Date.now();
    const payload = await helperFetch("/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bvid: video.bvid,
        cid: video.cid,
        page: video.page,
        title: video.title,
        partTitle: video.partTitle,
        generationId,
        sourceHash,
        operation: "transcribe-and-summarize",
        lessonIdentity: {
          bvid: video.bvid,
          cid: video.cid,
          pageUrl: String(request.body.url),
          partIndex: video.page - 1,
          partTitle: video.partTitle,
          videoTitle: video.title,
          sourceType: "bilibili",
          createdAt: Date.now(),
        },
      }),
    }, "", 15000);
    response.status(202).json(payload);
  } catch (error) {
    next(error);
  }
});

app.get("/api/helper/jobs/:id", async (request, response, next) => {
  try {
    response.json(await helperFetch(`/jobs/${encodeURIComponent(request.params.id)}`, {}, "", 5000));
  } catch (error) {
    next(error);
  }
});

app.use((error, request, response, next) => {
  console.error(error.message);
  response.status(400).json({ ok: false, error: error.message || "请求处理失败" });
});

const distPath = path.join(projectRoot, "dist");
if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.use((request, response, next) => {
    if (request.path.startsWith("/api/")) return next();
    response.sendFile(path.join(distPath, "index.html"));
  });
}

if (!existsSync(vaultRoot)) {
  console.error(`Obsidian Vault does not exist: ${vaultRoot}`);
  process.exit(1);
}

await rebuildMastery();
await Promise.all([rebuildIndex(), rebuildAnnotations()]);
chokidar.watch(vaultRoot, {
  ignored: [/(^|[\\/])\.obsidian([\\/]|$)/, /(^|[\\/])\.trash([\\/]|$)/],
  ignoreInitial: true,
}).on("all", scheduleRebuild);

app.listen(port, "127.0.0.1", () => {
  console.log(`Obsidian Companion API: http://127.0.0.1:${port}`);
  if (existsSync(distPath)) console.log(`Obsidian Companion: http://127.0.0.1:${port}`);
  ensureHelperRunning().catch((error) => console.warn(`语音识别组件暂未启动：${error.message}`));
});
