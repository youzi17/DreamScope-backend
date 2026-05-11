# Architecture Decision Records (ADR)

记录 DreamScope 项目中的关键技术决策，采用标准 ADR 格式（Context → Decision → Consequences）。

## 决策列表

| 编号 | 标题 | 状态 | 日期 |
|------|------|------|------|
| [ADR-001](./001-vector-search-pgvector.md) | 向量检索方案选择 pgvector | Accepted | 2026-03-12 |
| [ADR-002](./002-sse-over-websocket.md) | 流式协议选择 SSE 而非 WebSocket | Accepted | 2026-03-12 |

## 如何新增 ADR

1. 复制模板，编号递增（如 `003-xxx.md`）
2. 填写 Context、Decision、Rationale、Consequences
3. 更新本文件的决策列表
