import crypto from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import matter from "gray-matter";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sourceRoot = path.resolve(
  process.env.FEISHU_LCR_PATH || path.join(projectRoot, "imports", "feishu-lcr"),
);
const vaultRoot = path.resolve(
  process.env.OBSIDIAN_VAULT_PATH || path.join(projectRoot, "demo-vault"),
);
const destinationRoot = path.join(vaultRoot, "20-Work", "EviChain-LCR");
const stagingRoot = path.join(projectRoot, `.import-feishu-lcr-${crypto.randomBytes(4).toString("hex")}`);

const documents = [
  {
    sourceDirectory: "01_Evidential Learning-Based Legal Case Retrieval with Noisy Correspondence",
    destinationDirectory: "01-Evidential-LCR",
    destinationFile: "Evidential-Learning-Based-Legal-Case-Retrieval.md",
    title: "Evidential Learning-Based Legal Case Retrieval with Noisy Correspondence",
    type: "paper",
    status: "reference",
    tags: ["paper", "legal-case-retrieval", "evidential-learning", "uncertainty"],
    topics: ["Legal Case Retrieval", "Deep Evidential Learning", "Noisy Correspondence", "Uncertainty Quantification"],
    assets: ["UQ4TC_Tutorial_SIGIR23_Slides.pdf"],
  },
  {
    sourceDirectory: "02_Multi-View LCR V2 (with Chuhui)",
    destinationDirectory: "02-Multi-View-LCR-V2",
    destinationFile: "Multi-View-LCR-V2.md",
    title: "Multi-View LCR V2 (with Chuhui)",
    type: "research-plan",
    status: "active",
    tags: ["project", "research-plan", "multi-view-learning", "legal-case-retrieval"],
    topics: ["Multi-View Learning", "Event Chain", "Evidence Fusion", "Optimal Transport", "Abstention"],
    assets: ["嵌入表格_页面截图.png"],
  },
  {
    sourceDirectory: "03_EviChain-LCR研究记录",
    destinationDirectory: "03-Research-Log",
    destinationFile: "EviChain-LCR研究记录.md",
    title: "EviChain-LCR研究记录",
    type: "research-log",
    status: "active",
    tags: ["experiment", "research-log", "event-chain", "legal-case-retrieval"],
    topics: ["EviChain-LCR", "Event Chain", "Multi-View Evidence", "SAEML", "Experiment Analysis"],
    assets: ["图片_01_块158.png", "图片_02_块161.png", "图片_03_块166.png"],
  },
];

function ensureWithin(root, target) {
  const relative = path.relative(path.resolve(root), path.resolve(target));
  if (relative.startsWith("..") || path.isAbsolute(relative)) throw new Error(`路径越界：${target}`);
  return path.resolve(target);
}

function localReferences(content) {
  const references = [];
  for (const match of content.matchAll(/!\[[^\]]*\]\(([^)]+)\)|\[[^\]]+\]\(([^)]+)\)/g)) {
    const raw = (match[1] || match[2] || "").trim().replace(/^<|>$/g, "").split(/\s+\"/)[0];
    if (!raw || /^(?:https?:|mailto:|data:|#)/i.test(raw)) continue;
    references.push(decodeURIComponent(raw));
  }
  return references;
}

function indexMarkdown(importedAt) {
  const body = `# EviChain-LCR 研究项目

这组资料来自飞书导出，围绕带噪声对应关系的法律案例检索、双视角事件链建模与证据融合展开。

## 项目导航

- [[./01-Evidential-LCR/Evidential-Learning-Based-Legal-Case-Retrieval|Evidential Learning-Based Legal Case Retrieval with Noisy Correspondence]]：原始论文、基础方法与延伸文献。
- [[./02-Multi-View-LCR-V2/Multi-View-LCR-V2|Multi-View LCR V2]]：双编码器、反一致性、最优传输融合和拒答机制的研究方案。
- [[./03-Research-Log/EviChain-LCR研究记录|EviChain-LCR 研究记录]]：当前实现、实验观察与待完成事项。

## 研究主线

**带噪法律案例检索 → 多视角文本与事件链建模 → 不确定性证据融合 → 冲突检测与选择性拒答**
`;
  return matter.stringify(body, {
    title: "EviChain-LCR 研究项目",
    type: "project-index",
    layer: "C",
    status: "active",
    project: "EviChain-LCR",
    tags: ["project", "legal-case-retrieval", "evidential-learning", "multi-view-learning"],
    topics: ["Legal Case Retrieval", "Deep Evidential Learning", "Event Chain", "Evidence Fusion"],
    source_type: "feishu",
    source_collection: "feishu-2026-08-04",
    source_path: sourceRoot,
    imported: importedAt,
  });
}

async function copyTree(sourceDirectory, targetDirectory) {
  const entries = await fs.readdir(sourceDirectory, { withFileTypes: true });
  for (const entry of entries) {
    const source = ensureWithin(stagingRoot, path.join(sourceDirectory, entry.name));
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
  await fs.access(sourceRoot, fsConstants.R_OK);
  try {
    await fs.access(destinationRoot);
    throw new Error(`目标已经存在，未覆盖：${destinationRoot}`);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  const importedAt = new Date().toISOString();
  let destinationCreated = false;
  await fs.mkdir(stagingRoot, { recursive: false });

  try {
    for (const document of documents) {
      const sourceDirectory = ensureWithin(sourceRoot, path.join(sourceRoot, document.sourceDirectory));
      const sourceMarkdown = ensureWithin(sourceDirectory, path.join(sourceDirectory, "正文.md"));
      const raw = await fs.readFile(sourceMarkdown, "utf8");
      const parsed = matter(raw);
      const references = localReferences(parsed.content);

      for (const asset of document.assets) {
        const sourceAsset = ensureWithin(sourceDirectory, path.join(sourceDirectory, asset));
        await fs.access(sourceAsset, fsConstants.R_OK);
        if (!references.includes(asset)) throw new Error(`${document.title} 未引用预期附件：${asset}`);
      }
      for (const reference of references) {
        await fs.access(ensureWithin(sourceDirectory, path.join(sourceDirectory, reference)), fsConstants.R_OK);
      }

      const targetDirectory = ensureWithin(stagingRoot, path.join(stagingRoot, document.destinationDirectory));
      await fs.mkdir(targetDirectory, { recursive: false });
      const markdown = matter.stringify(parsed.content, {
        ...parsed.data,
        title: document.title,
        type: document.type,
        layer: "C",
        status: document.status,
        project: "EviChain-LCR",
        tags: document.tags,
        topics: document.topics,
        source_type: "feishu",
        source_collection: "feishu-2026-08-04",
        source_path: sourceMarkdown,
        imported: importedAt,
      });
      await fs.writeFile(path.join(targetDirectory, document.destinationFile), markdown, {
        encoding: "utf8",
        flag: "wx",
      });

      for (const asset of document.assets) {
        await fs.copyFile(
          ensureWithin(sourceDirectory, path.join(sourceDirectory, asset)),
          ensureWithin(targetDirectory, path.join(targetDirectory, asset)),
          fsConstants.COPYFILE_EXCL,
        );
      }
    }

    await fs.writeFile(path.join(stagingRoot, "Index.md"), indexMarkdown(importedAt), {
      encoding: "utf8",
      flag: "wx",
    });

    const stagedMarkdown = [];
    const stagedAssets = [];
    for (const document of documents) {
      const directory = path.join(stagingRoot, document.destinationDirectory);
      const names = await fs.readdir(directory);
      stagedMarkdown.push(...names.filter((name) => name.toLowerCase().endsWith(".md")));
      stagedAssets.push(...names.filter((name) => !name.toLowerCase().endsWith(".md")));
    }
    if (stagedMarkdown.length !== documents.length || stagedAssets.length !== 5) {
      throw new Error(`暂存校验失败：${stagedMarkdown.length} 篇正文，${stagedAssets.length} 个附件`);
    }

    await fs.mkdir(path.dirname(destinationRoot), { recursive: true });
    await fs.mkdir(destinationRoot, { recursive: false });
    destinationCreated = true;
    await copyTree(stagingRoot, destinationRoot);
    await fs.rm(stagingRoot, { recursive: true, force: true });
    console.log(JSON.stringify({
      ok: true,
      destinationRoot,
      notes: documents.length + 1,
      assets: stagedAssets.length,
      project: "EviChain-LCR",
    }, null, 2));
  } catch (error) {
    await fs.rm(stagingRoot, { recursive: true, force: true });
    if (destinationCreated) await fs.rm(destinationRoot, { recursive: true, force: true });
    throw error;
  }
}

await main();
