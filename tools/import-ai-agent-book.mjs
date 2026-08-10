import crypto from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.resolve(process.env.AI_AGENT_BOOK_PATH || path.join(projectRoot, "..", "ai-agent-book"));
const vaultRoot = path.resolve(process.env.OBSIDIAN_VAULT_PATH || path.join(projectRoot, "demo-vault"));
const destinationRoot = path.join(vaultRoot, "10-Knowledge", "AI-Agent-Book");
const stagingRoot = path.join(projectRoot, `.import-ai-agent-book-${crypto.randomBytes(4).toString("hex")}`);

const chapters = [
  { file: "introduction.md", label: "引言", topics: ["AI Agent", "架构设计", "工程实践"] },
  { file: "chapter1.md", label: "第 1 章 · AI Agent 入门", topics: ["AI Agent", "ReAct", "Harness", "编排"] },
  { file: "chapter2.md", label: "第 2 章 · 上下文工程", topics: ["上下文工程", "KV Cache", "提示工程", "Agent Skills"] },
  { file: "chapter3.md", label: "第 3 章 · 用户记忆和知识库", topics: ["用户记忆", "RAG", "知识库", "知识图谱"] },
  { file: "chapter4.md", label: "第 4 章 · 工具", topics: ["工具调用", "MCP", "异步 Agent", "安全"] },
  { file: "chapter5.md", label: "第 5 章 · Coding Agent 与代码生成", topics: ["Coding Agent", "代码生成", "文件系统", "Agent 自举"] },
  { file: "chapter6.md", label: "第 6 章 · Agent 的评估", topics: ["Agent 评估", "LLM-as-a-Judge", "可观测性", "Benchmark"] },
  { file: "chapter7.md", label: "第 7 章 · 模型后训练", topics: ["模型后训练", "SFT", "强化学习", "奖励设计"] },
  { file: "chapter8.md", label: "第 8 章 · Agent 的持续进化", topics: ["持续进化", "经验学习", "Prompt", "Harness"] },
  { file: "chapter9.md", label: "第 9 章 · 多模态与实时交互", topics: ["多模态", "语音 Agent", "Computer Use", "机器人"] },
  { file: "chapter10.md", label: "第 10 章 · 多 Agent 协作", topics: ["多 Agent", "协作", "编排", "Agent 社会"] },
  { file: "afterword.md", label: "后记", topics: ["AI Agent", "Harness", "技术趋势"] },
  { file: "reference-answers.md", label: "思考题参考答案", topics: ["AI Agent", "思考题", "参考答案"] },
];

function ensureWithin(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(`路径越界：${target}`);
  return path.resolve(target);
}

function cleanBookMarkdown(content) {
  return content
    .replace(/^(#{1,6}\s+.+?)\s+\{[^}\n]+\}\s*$/gm, "$1")
    .replace(/(\]\([^)]+\))\{[^}\n]+\}/g, "$1")
    .trimStart();
}

function markdownTitle(content, fallback) {
  return content.match(/^#\s+(.+)$/m)?.[1]?.trim() || fallback;
}

function imageReferences(content) {
  return [...content.matchAll(/!\[[^\]]*\]\((images\/[^)\s]+)(?:\s+"[^"]*")?\)/g)].map((match) => match[1]);
}

function indexMarkdown() {
  const rows = chapters.map((chapter) => {
    const id = path.basename(chapter.file, ".md");
    return `| [[${id}|${chapter.label}]] | ${chapter.topics.join(" · ")} |`;
  }).join("\n");
  const body = `# 深入理解 AI Agent · 知识索引

> 来源：李博杰等，《深入理解 AI Agent：设计原理与工程实践》  
> 本地源目录：\`${sourceRoot}\`  
> 开源许可：[Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0)  
> 项目地址：[bojieli/ai-agent-book](https://github.com/bojieli/ai-agent-book)

核心公式：**Agent = LLM + 上下文 + 工具**。

| 章节 | 核心知识 |
| --- | --- |
${rows}

## 使用方式

- 在网页“知识索引”中按领域或知识点搜索并跳转。
- 在 Obsidian 中点击上表的双向链接进入对应章节。
- 实验代码没有复制进 Vault，仍在原项目的 \`chapter1\` 至 \`chapter10\` 目录中运行。
`;
  return matter.stringify(body, {
    title: "深入理解 AI Agent · 知识索引",
    type: "book-index",
    layer: "B",
    status: "reference",
    topics: ["AI Agent", "上下文工程", "知识库", "工具调用", "Agent 评估", "多 Agent"],
    source_type: "book",
    source_collection: "ai-agent-book",
    source_path: sourceRoot,
    license: "Apache-2.0",
    imported: new Date().toISOString(),
  });
}

async function copyTree(sourceDirectory, targetDirectory) {
  const entries = await fs.readdir(sourceDirectory, { withFileTypes: true });
  const ordered = entries.sort((left, right) => Number(left.name === "Index.md") - Number(right.name === "Index.md"));
  for (const entry of ordered) {
    const source = path.join(sourceDirectory, entry.name);
    const target = ensureWithin(destinationRoot, path.join(targetDirectory, entry.name));
    if (entry.isDirectory()) {
      await fs.mkdir(target, { recursive: false });
      await copyTree(source, target);
    } else if (entry.isFile()) {
      await fs.copyFile(source, target, fsConstants.COPYFILE_EXCL);
    }
  }
}

async function main() {
  await fs.access(path.join(sourceRoot, "book", "chapter1.md"), fsConstants.R_OK);
  try {
    await fs.access(destinationRoot);
    throw new Error(`目标已经存在，未覆盖：${destinationRoot}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const referencedImages = new Set();
  let destinationCreated = false;
  await fs.mkdir(stagingRoot, { recursive: true });
  try {
    for (const chapter of chapters) {
      const source = ensureWithin(sourceRoot, path.join(sourceRoot, "book", chapter.file));
      const raw = await fs.readFile(source, "utf8");
      const parsed = matter(raw);
      const content = cleanBookMarkdown(parsed.content);
      imageReferences(content).forEach((reference) => referencedImages.add(reference));
      const markdown = matter.stringify(content, {
        ...parsed.data,
        title: markdownTitle(content, chapter.label),
        type: "book-chapter",
        layer: "B",
        status: "reference",
        topics: chapter.topics,
        source_type: "book",
        source_collection: "ai-agent-book",
        source_path: source,
        source_url: `https://github.com/bojieli/ai-agent-book/blob/main/book/${chapter.file}`,
        license: "Apache-2.0",
        imported: new Date().toISOString(),
      });
      await fs.writeFile(path.join(stagingRoot, chapter.file), markdown, { encoding: "utf8", flag: "wx" });
    }

    for (const reference of referencedImages) {
      const source = ensureWithin(path.join(sourceRoot, "book"), path.join(sourceRoot, "book", reference));
      const target = ensureWithin(stagingRoot, path.join(stagingRoot, reference));
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(source, target, fsConstants.COPYFILE_EXCL);
    }

    await fs.writeFile(path.join(stagingRoot, "Index.md"), indexMarkdown(), { encoding: "utf8", flag: "wx" });
    const importedMarkdown = (await fs.readdir(stagingRoot)).filter((name) => name.endsWith(".md"));
    if (importedMarkdown.length !== chapters.length + 1) throw new Error("章节校验失败");
    await fs.mkdir(path.dirname(destinationRoot), { recursive: true });
    await fs.mkdir(destinationRoot, { recursive: false });
    destinationCreated = true;
    await copyTree(stagingRoot, destinationRoot);
    await fs.rm(stagingRoot, { recursive: true, force: true });
    console.log(JSON.stringify({ ok: true, destinationRoot, chapters: chapters.length, images: referencedImages.size }, null, 2));
  } catch (error) {
    await fs.rm(stagingRoot, { recursive: true, force: true });
    if (destinationCreated) await fs.rm(destinationRoot, { recursive: true, force: true });
    throw error;
  }
}

await main();
