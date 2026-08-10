import type { NoteSummary } from "./types";

export type ContentKind = "materials" | "learning" | "concepts" | "papers" | "experiments" | "projects" | "people" | "outputs" | "rules";

export const contentKinds: Array<{ id: ContentKind | "all"; label: string }> = [
  { id: "all", label: "全部笔记" },
  { id: "materials", label: "A · 原始素材" },
  { id: "learning", label: "B · 学习笔记" },
  { id: "concepts", label: "B · 概念知识" },
  { id: "papers", label: "B · 论文" },
  { id: "experiments", label: "C · 实验记录" },
  { id: "projects", label: "C · 研究项目" },
  { id: "people", label: "B · 人物与实验室" },
  { id: "outputs", label: "C · 创作输出" },
  { id: "rules", label: "D · 规则模板" },
];

export function contentKind(note: NoteSummary): ContentKind {
  const haystack = `${note.type} ${note.id} ${note.title} ${note.tags.join(" ")}`.toLowerCase();
  if (note.layer === "A" || /capture|raw-material|inbox|素材/.test(haystack)) return "materials";
  if (/paper|论文|literature|文献/.test(haystack)) return "papers";
  if (/experiment|result|failure|实验|结果|复现/.test(haystack)) return "experiments";
  if (/research-project|work-index|project|decision-log|question|tailrank|hamur|项目/.test(haystack) && note.layer === "C") return "projects";
  if (/lab|author|person|zhao|赵翔宇|实验室/.test(haystack)) return "people";
  if (note.layer === "D" || /rule|template|rubric|skill|system|规则|模板/.test(haystack)) return "rules";
  if (note.layer === "C" || /report|outline|output|article|综述|报告|作业/.test(haystack)) return "outputs";
  if (/concept|method|model|algorithm|概念|方法/.test(haystack)) return "concepts";
  return "learning";
}

export function contentKindLabel(note: NoteSummary) {
  return contentKinds.find((item) => item.id === contentKind(note))?.label || "学习笔记";
}

export function noteProject(note: NoteSummary) {
  if (note.project) return note.project;
  if (/tailrank|hamur/i.test(`${note.id} ${note.title} ${note.tags.join(" ")}`)) return "TailRank-HAMUR";
  if (/赵翔宇|zhao xiangyu/i.test(`${note.id} ${note.title} ${note.tags.join(" ")}`)) return "赵翔宇实验室准备";
  return "";
}
