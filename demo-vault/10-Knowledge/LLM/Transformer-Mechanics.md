---
title: Transformer 工作机制
layer: B
type: concept
status: refined
topics: [Transformer, Attention, LLM]
---

# Transformer 工作机制

## Self-Attention

Self-Attention 通过 Query、Key 和 Value 在序列内部建立动态依赖。缩放点积避免维度增大后 softmax 过度饱和。

## 残差与归一化

残差连接提供稳定的梯度通路，LayerNorm 控制激活尺度。Pre-Norm 通常更利于深层网络训练。

## 推理成本

自回归推理使用 KV Cache 避免重复计算历史 token，但缓存大小会随序列长度线性增长。

## 关联

- [[10-Knowledge/LLM/RAG-Evaluation|RAG 评估方法]]
- [[10-Knowledge/Foundations/PyTorch-Training-Loop|PyTorch 训练闭环]]

