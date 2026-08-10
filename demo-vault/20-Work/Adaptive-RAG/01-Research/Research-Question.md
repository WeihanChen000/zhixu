---
title: 何时应该跳过检索
layer: C
type: research-question
status: active
project: Adaptive-RAG
topics: [RAG, 路由]
---

# 何时应该跳过检索

## 核心问题

能否仅根据问题表示与模型置信度，预测直接回答、单步检索和多步检索三种路径？

## 假设

对事实稳定、答案空间窄的问题，直接回答可以显著降低延迟；对时效性或组合推理问题，检索仍然必要。

## 风险

路由器可能把“模型自信”误当作“答案正确”，需要使用 [[10-Knowledge/LLM/RAG-Evaluation|忠实度指标]] 约束。

