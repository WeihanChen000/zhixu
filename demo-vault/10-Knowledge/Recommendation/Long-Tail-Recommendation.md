---
title: 长尾推荐
layer: B
type: concept
status: refined
importance: high
topics: [推荐系统, 长尾, Embedding]
---

# 长尾推荐

## 问题

热门物品获得更多交互，模型因此学习得更充分；尾部物品表示稀疏，容易在排序中持续失去曝光。

## 常见机制

语义 embedding 可以为低频物品补充内容信息，重加权和对比学习可以改善尾部梯度信号。

## 必要对照

必须比较随机 embedding、同参数量适配器和不同流行度分组，才能区分语义信息与单纯增加容量。

## 评价

使用 [[10-Knowledge/Recommendation/Ranking-Metrics|推荐排序指标]] 并报告 head、mid、tail 三组结果。

