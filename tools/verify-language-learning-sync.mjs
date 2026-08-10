import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { syncLanguageLearning } from "../server/language-learning.mjs";


const vaultRoot = await fs.mkdtemp(path.join(os.tmpdir(), "language-learning-sync-"));
try {
  const items = [
    { language: "english", text: "serendipity", part: "n.", meaning: "意外发现珍奇事物的能力", score: 2, reviews: 3, lastSeen: 1786300000, dueAt: 1786900000 },
    { language: "english", text: "epiphany", part: "n.", meaning: "顿悟", score: 1, reviews: 2, lastSeen: 1786200000, dueAt: 1786500000 },
    { language: "cantonese", text: "一齊溫書啦。", jyutping: "jat1 cai4 wan1 syu1 laa1", meaning: "一起复习吧。", scene: "学习交流", score: 2, reviews: 4, lastSeen: 1786300000, dueAt: 1787000000 },
  ];
  const first = await syncLanguageLearning({ vaultRoot, rawItems: items });
  assert.equal(first.total, 3);
  assert.equal(first.created, 3);

  const englishPath = path.join(
    vaultRoot,
    "10-Knowledge",
    "Language-Learning",
    "English",
    "serendipity.md",
  );
  const firstMarkdown = await fs.readFile(englishPath, "utf8");
  assert.match(firstMarkdown, /Cambridge/);
  assert.match(firstMarkdown, /\[\[10-Knowledge\/Language-Learning\/English\/epiphany\|epiphany\]\]/);
  await fs.appendFile(englishPath, "\n这是我手写的补充。\n", "utf8");

  items[0].reviews = 4;
  const second = await syncLanguageLearning({ vaultRoot, rawItems: items });
  assert.equal(second.total, 3);
  const secondMarkdown = await fs.readFile(englishPath, "utf8");
  assert.match(secondMarkdown, /累计复习\*\*：4 次/);
  assert.match(secondMarkdown, /这是我手写的补充。/);
  assert.equal((secondMarkdown.match(/language-learning-sync:start/g) || []).length, 1);
  console.log("Language learning vault sync: OK");
} finally {
  await fs.rm(vaultRoot, { recursive: true, force: true });
}
