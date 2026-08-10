---
title: Experiment 001 · 路由消融
layer: C
type: experiment
status: active
project: Adaptive-RAG
topics: [RAG, 消融, 实验]
---

# Experiment 001 · 路由消融

## 设置

比较始终检索、从不检索、规则路由和学习路由四种策略。固定生成模型、检索器与上下文预算。

## 指标

答案准确率、忠实度、平均检索次数、P50/P95 延迟与单位问题成本。

## 对照

遵循 [[10-Knowledge/Foundations/Experiment-Reliability|实验可靠性清单]]，使用三个随机种子并保存路由错误案例。

## 当前状态

已完成数据切分和评估脚本，下一步运行规则基线。

