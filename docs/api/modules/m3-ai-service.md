# M3: AI 服务模块

> 版本：v3.0 | 状态：已实现 ✅
>
> v2.0 变更：新增 Function Calling（tools 参数）支持，供 M4 Agent ReAct 循环使用。SSE 输出改为手动写流（非 @Sse 装饰器）。降级链由工厂函数动态组装。
>
> v3.0 变更：`chatStructured()` 新增意图分类用途，供 M4 意图路由器判断用户意图（追问/统计/对比）。

---

## 1. 模块职责

**AI 服务模块（Chat 部分）**：在 M2 前置的 Embedding 能力基础上，补全 Chat/Stream 能力，为 M4 梦境解析和对话追问提供统一的 AI 调用接口。

核心职责：
- **多模型适配**：策略模式封装通义千问、DeepSeek，对外暴露统一接口
- **SSE 流式响应**：统一流式输出协议，供 M4 解析和对话模块消费
- **模型降级容灾**：主模型超时/失败时自动切换备用模型
- **结构化输出**：AI 按预定义 Schema 输出 JSON，用于象征提取、解析结果、意图分类（v3.0）
- **Token 用量统计**：记录每次调用的 Token 消耗，为成本控制提供数据

---

## 2. 关键设计决策

### 2.1 为什么用策略模式而非 if-else

新增模型只需实现 `ChatProviderInterface`，不改动任何业务代码，符合开闭原则。
if-else 分支随模型增加会变成"意大利面条"，难以维护。

### 2.2 为什么 Embedding 和 Chat 分离为两个接口

- Embedding 是 M2 知识库引擎的前置依赖，必须先完成
- Chat 接口只有 M4 才需要，两者生命周期不同
- 分离后可以为 Embedding 和 Chat 选择不同的模型（如 Embedding 用通义千问，Chat 用 DeepSeek）
- 接口职责单一，测试更容易

### 2.3 为什么选 SSE 而非 WebSocket

见 ADR-002。核心原因：AI 生成是单向推送，SSE 基于标准 HTTP，Nginx 无需额外配置，NestJS 原生支持 `@Sse()` 装饰器，实现成本最低。

### 2.4 结构化输出：为什么不用 JSON.parse 后处理

直接让 AI 输出 JSON 字符串再 parse 有两个问题：
1. 大模型输出不稳定，容易在 JSON 前后加多余文字导致 parse 失败
2. 流式输出时无法边流边 parse

选择方案：**非流式调用 + JSON Schema 约束**。象征提取和解析结果生成使用非流式调用，通过 system prompt 严格约束输出格式，并在应用层做 JSON 解析兜底（失败时重试一次）。

### 2.5 降级策略：为什么不用熔断器

熔断器（Circuit Breaker）适合高频调用场景，防止雪崩。本项目 AI 调用频率较低（用户触发），简单的顺序降级（主模型 → 备用模型 → 报错）已经足够，引入熔断器会增加不必要的复杂度。

### 2.6 Token 计数：为什么在 Provider 层而非 Service 层

不同模型的 Token 计数方式不同（tiktoken for OpenAI，通义千问有自己的计数 API）。放在 Provider 层，每个 Provider 自己负责计数，Service 层只关心结果。

---

## 3. 文件地图

```
src/modules/ai/
├── ai.module.ts                          # 模块声明，@Global 全局导出 AiService + EmbeddingService
├── ai.service.ts                         # AI 服务主入口：模型选择、降级编排、tools 透传
├── providers/
│   ├── ai-provider.interface.ts          # 统一 Provider 接口（Embedding + Chat + Tools 类型定义）
│   ├── qwen-embedding.provider.ts        # 通义千问 Embedding（text-embedding-v4，1024 维）
│   ├── qwen-chat.provider.ts             # 通义千问 Chat（支持 Function Calling）
│   └── deepseek-chat.provider.ts         # DeepSeek Chat（降级备用，支持 Function Calling）
├── services/
│   ├── embedding.service.ts              # Embedding 服务
│   └── token-counter.service.ts          # Token 用量统计
└── dto/
    └── structured-output.dto.ts          # 结构化输出 Schema + Prompt 模板
```

---

## 4. 接口设计

### 4.1 ChatProviderInterface（扩展现有接口）

```typescript
// 在 ai-provider.interface.ts 中补充 Chat 部分

/** 对话消息 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';  // v2.0: 新增 tool 角色
  content: string;
  tool_call_id?: string;  // v2.0: Tool 调用结果关联 ID
}

/** Tool 定义（OpenAI Function Calling 格式） */
export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;  // JSON Schema
  };
}

/** 调用选项 */
export interface ChatOptions {
  /** 温度，控制随机性，0-1，默认 0.7 */
  temperature?: number;
  /** 最大输出 Token 数 */
  maxTokens?: number;
  /** 模型名称（覆盖 Provider 默认值） */
  model?: string;
  /** v2.0: Tool 定义列表，Agent ReAct 循环传入 */
  tools?: ToolDefinition[];
}

/** Chat Provider 接口 */
export interface ChatProviderInterface {
  /** 流式对话，返回 AsyncIterable<string>，每次 yield 一个 token 片段 */
  chatStream(messages: ChatMessage[], options?: ChatOptions): AsyncIterable<string>;

  /** 非流式对话，用于结构化输出和 Agent ReAct 循环（含 tool_call 响应） */
  chat(messages: ChatMessage[], options?: ChatOptions): Promise<string>;

  /** 模型名称标识 */
  readonly modelName: string;
}
```

### 4.2 AiService 主入口

```typescript
// ai.service.ts 对外暴露的方法

class AiService {
  /**
   * 流式对话
   * 自动选择主模型，失败时降级到备用模型
   * 返回 AsyncIterable<string>，供 Controller 转换为 SSE
   */
  chatStream(messages: ChatMessage[], options?: ChatOptions): AsyncIterable<string>;

  /**
   * 非流式对话（用于结构化输出）
   * 失败时重试一次，再失败则抛出异常
   */
  chat(messages: ChatMessage[], options?: ChatOptions): Promise<string>;

  /**
   * 结构化输出
   * 内部调用 chat()，解析 JSON，失败时重试一次
   */
  chatStructured<T>(messages: ChatMessage[], schema: string): Promise<T>;
}
```

---

## 5. 降级策略

> **v2.0 变更**：降级链由工厂函数根据 API Key 配置动态组装，未配置 Key 的 Provider 不会加入降级链。实际部署为 Qwen → DeepSeek 双模型。

```
主模型（qwen-max）
    │
    ├── 超时（30s）或 API 错误
    │         ↓
    │   备用模型（deepseek-chat）
    │         │
    │         ├── 超时（30s）或 API 错误
    │         │         ↓
    │         │   抛出 AiServiceException（502）
    │         │
    │         └── 成功 → 返回结果（记录 warn 日志：使用了备用模型）
    │
    └── 成功 → 返回结果
```

降级时记录 warn 日志，包含：失败模型名、错误信息、实际使用的模型名。

---

## 6. SSE 流式输出协议

### 后端输出格式

> **v2.0 变更**：SSE 改为 `@Res() response: Response` 手动写流（非 NestJS `@Sse()` 装饰器），以支持 Agent Tool 调用过程的实时推送。

```
// Agent 开始思考
data: {"type": "thinking", "content": "正在分析梦境中的象征..."}

// Agent 调用 Tool
data: {"type": "tool_call", "name": "knowledge_search", "arguments": {"query": "水 弗洛伊德", "school": "freudian"}}

// Tool 执行结果摘要
data: {"type": "tool_result", "name": "knowledge_search", "summary": "找到 8 条相关知识片段"}

// Agent 生成最终回答（逐块流式）
data: {"type": "token", "content": "在弗洛伊德的理论中"}
data: {"type": "token", "content": "，水象征着..."}

// 完成
data: {"type": "done", "usage": {"promptTokens": 1200, "completionTokens": 850, "toolCalls": 3}}

// 错误
data: {"type": "error", "message": "AI 服务暂时繁忙"}
```

事件类型：
- `thinking`：Agent 思考状态，前端展示思考动画
- `tool_call`：Agent 调用 Tool，前端展示工具调用卡片
- `tool_result`：Tool 执行结果摘要，前端更新工具调用状态
- `token`：AI 生成的文本片段，前端追加到显示区域（打字机效果）
- `done`：流结束标志，携带 Token 用量统计
- `error`：错误事件，前端展示错误提示

### 前端消费方式

> **v2.0 变更**：由于 Agent SSE 使用 POST 请求（非 GET），前端不能使用原生 `EventSource`（只支持 GET）。改用 `fetch + ReadableStream` 消费 SSE。

```typescript
// composables/useSSE.ts
const response = await fetch('/api/dreams/:dreamId/interpret', {
  method: 'POST',
  headers: {
    'Authorization': `Bearer ${accessToken}`,
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({ /* 可选参数 */ }),
});

const reader = response.body.getReader();
const decoder = new TextDecoder();

while (true) {
  const { done, value } = await reader.read();
  if (done) break;

  const chunk = decoder.decode(value);
  // 解析 SSE data 行
  for (const line of chunk.split('\n')) {
    if (!line.startsWith('data: ')) continue;
    const data = JSON.parse(line.slice(6));

    switch (data.type) {
      case 'thinking':
        // 展示思考动画
        break;
      case 'tool_call':
        // 展示工具调用卡片（类似 ChatGPT "Searching..."）
        break;
      case 'tool_result':
        // 更新工具调用状态
        break;
      case 'token':
        // 追加到显示区域（打字机效果）
        displayText.value += data.content;
        break;
      case 'done':
        // 保存 Token 用量
        break;
      case 'error':
        // 展示错误提示
        break;
    }
  }
}
```

> **注意**：浏览器原生 `EventSource` 不支持自定义 Header，JWT Token 需通过 URL 查询参数传递（`?token=xxx`）。后端需在 SSE 接口的 Guard 中支持从 query 参数读取 Token。

---

## 7. 结构化输出 Schema

### 7.1 象征提取（SymbolExtraction）

```typescript
// dto/structured-output.dto.ts

/** 象征提取结果 */
export interface SymbolExtractionResult {
  /** 提取的象征列表 */
  symbols: string[];
}

// 对应的 system prompt 约束：
// "请从梦境文本中提取关键象征物，以 JSON 格式输出：
//  {"symbols": ["水", "飞行", "高塔"]}
//  只输出 JSON，不要有任何其他文字。"
```

### 7.2 梦境解析结果（InterpretationResult）

```typescript
/** 单个象征的解析 */
export interface SymbolInterpretation {
  /** 象征名称 */
  name: string;
  /** 该流派对此象征的解读 */
  meaning: string;
  /** 引用的知识库分块 ID（可选，来自 RAG 检索结果） */
  sourceChunkId?: string;
}

/** 单流派解析结果 */
export interface SchoolInterpretationResult {
  /** 流派标识 */
  school: 'freudian' | 'lacanian' | 'zhougong';
  /** 一句话综合解读 */
  summary: string;
  /** 象征解析列表 */
  symbols: SymbolInterpretation[];
  /** 详细分析（Markdown 格式） */
  analysis: string;
  /** 自我探索建议 */
  suggestions: string[];
}
```

---

## 8. Token 用量统计

`TokenCounterService` 负责记录每次 AI 调用的 Token 消耗，写入 `interpretations.token_count` 字段。

```
AI 调用完成
    │
    ├── 流式调用：从 done 事件中读取 usage
    └── 非流式调用：从响应的 usage 字段读取
    │
    ▼
TokenCounterService.record({
  model: 'qwen-max',
  promptTokens: 120,
  completionTokens: 85,
  totalTokens: 205,
})
    │
    ▼
写入 interpretations.token_count（异步，失败不阻断主流程）
```

---

## 9. 对外接口（其他模块如何使用）

M3 AI 服务模块通过 `@Global()` 全局导出 `AiService`，其他模块无需显式 import。

### M4 AgentModule 调用示例

```
// Agent ReAct 循环中调用 AI（非流式，含 tools 参数）
// AI 返回 tool_call 或 text，Agent 据此决定下一步
const response = await this.aiService.chat(messages, {
  tools: this.toolRegistry.toOpenAITools(),  // 传入 Tool 定义
  temperature: 0.7,
});

// 结构化象征提取（非流式，由 SymbolExtractTool 内部调用）
const result = await this.aiService.chatStructured<SymbolExtractionResult>(
  messages,
  '{"symbols": ["string"]}'
);

// 流式输出最终回答（Agent 完成推理后，分块 SSE 推送）
// 由 AgentController 手动写 SSE response
```

---

## 10. 模块依赖关系

```
AiModule（@Global）
    │
    ├── 导出：AiService（Chat 能力 + Function Calling）
    ├── 导出：EmbeddingService（Embedding 能力）
    │
    └── 内部依赖：
        ├── QwenChatProvider（通义千问，主模型）
        ├── DeepSeekChatProvider（DeepSeek，降级备用）
        ├── QwenEmbeddingProvider（text-embedding-v4）
        └── TokenCounterService

被依赖方：
    ├── KnowledgeModule → EmbeddingService（文档向量化）
    └── AgentModule → AiService（ReAct 循环中调用 AI，含 tools 参数）
```

---

## 11. 前端对接

> 本节描述前端如何消费 M3 提供的 SSE 流式接口，具体页面实现在 M4 前端文档中详述。

### 11.1 SSE 连接管理（useSSE composable）

```
frontend/src/composables/useSSE.ts

职责：
- 封装 fetch + ReadableStream 的 SSE 消费（POST 请求，非 EventSource）
- 处理多种事件类型：thinking / tool_call / tool_result / token / done / error
- 管理 Agent 思考步骤状态（供前端展示 Tool 调用过程）

对外暴露：
- startStream(url: string, body?: object): void
- stopStream(): void
- text: Ref<string>           // 累积的流式文本
- isStreaming: Ref<boolean>   // 是否正在流式输出
- toolCalls: Ref<ToolCallEvent[]>  // Agent Tool 调用步骤列表
- error: Ref<string | null>  // 错误信息
```

### 11.2 JWT Token 传递方式

> **v2.0 变更**：由于改用 `fetch` 消费 SSE（非 EventSource），JWT Token 直接通过 `Authorization` Header 传递，无需 URL query 参数的 workaround。

```
POST /api/dreams/:dreamId/interpret
Authorization: Bearer <access_token>
```

### 11.3 打字机效果实现

```
// 前端不需要做任何特殊处理
// 每收到一个 token 事件，直接追加到 displayText
// Vue 的响应式系统会自动触发 DOM 更新，天然实现打字机效果

// Agent 思考过程可视化：
// thinking 事件 → 展示思考动画
// tool_call 事件 → 展示工具调用卡片（类似 ChatGPT "Searching the web..."）
// tool_result 事件 → 更新卡片状态为完成
// token 事件 → 打字机效果输出最终回答
```

---

## 12. 面试考点

**后端（重点）**：
- **策略模式**：为什么用策略模式而非 if-else？开闭原则，新增模型不改业务代码。
- **Function Calling**：AI 不是真的调用函数，而是输出结构化 JSON 表示意图，应用层执行 Tool 并把结果喂回 AI。通义千问和 DeepSeek 都兼容 OpenAI Function Calling 格式。
- **SSE 手动写流 vs @Sse 装饰器**：Agent 场景需要 POST 请求（携带 body），且需要推送多种事件类型（thinking/tool_call/token/done），手动写 `response.write()` 更灵活。
- **降级策略**：顺序降级（主模型 → 备用 → 报错），降级链由工厂函数根据 API Key 动态组装。
- **结构化输出**：为什么不用流式 + JSON.parse？流式时无法边流边 parse；非流式 + system prompt 约束更稳定。
- **Token 计数**：为什么在 Provider 层？不同模型计数方式不同，Provider 层封装差异。

**前端（重点）**：
- **fetch + ReadableStream 消费 SSE**：Agent 使用 POST 请求，原生 EventSource 只支持 GET，因此改用 fetch 流式读取。
- **Agent 思考过程可视化**：根据 SSE 事件类型（thinking/tool_call/tool_result/token/done）分发到不同 UI 组件。
- **流式文本 vs Markdown 渲染**：流式过程显示纯文本，done 后切换 Markdown 渲染。
