---
title: PyTorch 训练闭环
layer: B
type: note
status: refined
topics: [PyTorch, 深度学习, 工程]
---

# PyTorch 训练闭环

## 最小结构

训练闭环由数据、前向计算、损失、反向传播、参数更新和验证构成。每一步都应能独立检查 shape、dtype、device 与数值范围。

```python
for batch in loader:
    optimizer.zero_grad(set_to_none=True)
    prediction = model(batch["x"])
    loss = criterion(prediction, batch["y"])
    loss.backward()
    optimizer.step()
```

## 稳定性检查

固定随机种子不等于完全可复现。还需要记录数据切分、依赖版本、硬件、混合精度策略和评价脚本。

## 关联

- [[10-Knowledge/Foundations/Experiment-Reliability|实验可靠性清单]]
- [[10-Knowledge/LLM/Transformer-Mechanics|Transformer 工作机制]]

