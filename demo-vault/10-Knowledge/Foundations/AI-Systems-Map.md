---
title: AI 系统知识地图
layer: B
type: note
status: refined
importance: high
topics: [AI 系统, 学习路线]
---

# AI 系统知识地图

一个可工作的 AI 系统不是单一模型，而是表示、训练、评估、数据和服务约束共同形成的闭环。

## 表示层

Tensor shape、token、embedding 和特征归一化决定信息如何进入模型。先掌握 [[10-Knowledge/Foundations/PyTorch-Training-Loop|PyTorch 训练闭环]]，再进入复杂架构。

## 模型层

[[10-Knowledge/LLM/Transformer-Mechanics|Transformer]] 负责序列建模，[[10-Knowledge/LLM/RAG-Evaluation|RAG]] 负责引入外部证据，推荐系统负责在候选空间中排序。

## 证据层

所有改进都必须落到可复现实验。参见 [[10-Knowledge/Foundations/Experiment-Reliability|实验可靠性清单]]。

