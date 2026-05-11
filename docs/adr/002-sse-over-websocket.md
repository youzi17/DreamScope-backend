# ADR-002: 流式协议选择 SSE 而非 WebSocket

> 状态：Accepted
> 日期：2026-03-12
> 决策者：DreamScope 团队

## Context（背景）

梦境解析和对话追问需要流式输出 AI 生成的文本，前端实时渲染"打字机效果"。需要在 SSE（Server-Sent Events）和 WebSocket 之间选择。

## Decision（决策）

选择 SSE 作为流式通信协议。

## Rationale（理由）

1. **单向推送场景**：AI 生成文本是服务端 → 客户端的单向数据流，不需要 WebSocket 的双向通信能力
2. **HTTP 兼容性好**：SSE 基于标准 HTTP，天然支持 Nginx 反向代理、CDN、负载均衡，无需额外配置 WebSocket 升级
3. **自动重连**：浏览器原生 EventSource API 内置断线重连机制
4. **实现简单**：NestJS 原生支持 SSE（`@Sse()` 装饰器），无需引入额外的 WebSocket 网关
5. **行业惯例**：OpenAI、Anthropic 等主流 AI API 均采用 SSE 作为流式输出协议

## Consequences（影响）

**正面**：
- 实现和运维成本低
- 与现有 HTTP 基础设施完全兼容

**负面**：
- 如果未来需要双向实时通信（如协作编辑），需要引入 WebSocket
- SSE 不支持二进制数据传输（本项目不需要）
