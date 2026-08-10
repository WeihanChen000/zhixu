---
title: RAG 评估方法
layer: B
type: concept
status: refined
importance: high
topics: [RAG, 检索, 评估]
---

# RAG 评估方法

## 拆开评估

RAG 不能只评估最终回答。需要分别测量检索召回、上下文相关性、答案忠实度与端到端任务成功率。

## 关键指标

- Retrieval Recall@K：证据是否进入候选集合。
- Context Precision：送入模型的内容是否真正相关。
- Faithfulness：回答是否被证据支持。
- Latency：检索和生成的总延迟。

## 失败模式

检索正确但模型忽略证据，或回答看似合理却引用错误来源，都会导致端到端指标掩盖真实原因。

## 项目应用

用于 [[20-Work/Adaptive-RAG/Index|Adaptive RAG 项目]] 的评价设计。

