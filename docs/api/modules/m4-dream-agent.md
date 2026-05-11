# M4: 梦境解析 Agent 模块

> 版本：v2.0 | 状态：已实现意图路由 + 多 Pipeline ✅

---

## 1. 模块职责

**本模块是 DreamScope 的核心业务层**，承载梦境记录、AI Agent 解析、追问对话三大功能。

与原 PRD 中固定 Pipeline 方案不同，本模块采用 **Agent 架构**：AI 作为自主推理的 Agent，通过 Tool 调用来完成梦境解析，而非硬编码的流水线。

### 为什么从 Pipeline 改为 Agent

| 维度 | 固定 Pipeline | Agent 架构 |
|------|-------------|-----------|
| 流程控制 | 硬编码：提取 → 检索 → 生成，顺序固定 | AI 自主决策调用哪些 Tool、调用几次、什么顺序 |
| 扩展性 | 新增步骤需改 Pipeline 代码 | 新增 Tool 即可，Agent 自动发现和使用 |
| 灵活性 | 每个梦境走相同流程 | Agent 根据梦境复杂度自适应（简单梦境少调几次，复杂梦境多轮推理） |
| 追问对话 | 需要单独的对话模块，与解析逻辑割裂 | Agent 天然支持多轮对话，解析和追问共用同一套推理机制 |

### 三个子模块

- **dream 子模块**：梦境记录 CRUD，纯数据管理，不涉及 AI
- **agent 子模块**：Agent 引擎核心，Tool 注册/执行、ReAct 循环、意图路由、多 Pipeline 分发
- **conversation 子模块**：对话持久化、消息管理、上下文窗口控制

---

## 2. 关键设计决策

### 2.1 意图路由：LLM 分类 + 多 Pipeline 混合架构（v2.0 新增）

**v2.0 核心变更**：在追问入口前插入 LLM 意图分类器，根据意图将请求路由到不同 Pipeline。

```
用户消息 → IntentClassifier（LLM 结构化输出）
  ├── dream_follow_up  → Agent ReAct 循环（原有流程，不变）
  ├── statistics_query  → 统计查询 Pipeline（查 DB → LLM 总结）
  └── dream_comparison  → 梦境对比 Pipeline（查多条 Dream → LLM 对比）
```

**为什么用 LLM 分类而非正则/规则**：
- 意图分类是高风险决策（错误分类 = 走错 Pipeline），需要语义理解
- 用户表达方式多样（"上周几个噩梦" vs "最近噩梦多不多"），正则难以穷举
- `chatStructured(temperature=0)` 输出稳定，自带重试机制

**为什么不把统计/对比做成 Agent Tool**：
- ReAct 循环为多步推理设计，统计查询是单步操作，走 Agent 会浪费 2-3 轮推理
- 现有 4 个 Tool 是解梦专用，混入统计 Tool 会污染 Tool 选择空间
- 独立 Pipeline 可独立测试，性能特征更清晰

**Fallback 策略**：分类失败时默认走 `dream_follow_up`，保证最坏情况等于现有行为。

### 2.2 Agent 引擎：自研 ReAct 循环 vs 框架（LangChain/LlamaIndex）

**选择自研轻量 ReAct 循环**。

**为什么不用 LangChain**：
- LangChain 的 JS/TS 版本 API 不稳定，版本间 breaking change 频繁
- 本项目 Tool 数量有限（4-5 个），不需要 LangChain 的复杂抽象
- 自研能深入理解 Agent 原理，这是本项目的核心学习目标
- 减少依赖，NestJS 的 DI 体系已经足够管理 Tool 的注册和注入

**ReAct 循环核心逻辑**（约 100 行代码）：
```
while (未完成 && 轮次 < maxIterations) {
  1. 将对话历史 + Tool 定义发给 AI（function calling 格式）
  2. AI 返回：
     - 如果是 tool_call → 执行对应 Tool，将结果追加到对话历史，继续循环
     - 如果是 text → Agent 认为任务完成，返回最终结果
  3. 轮次 +1
}
```

### 2.2 Tool 调用协议：OpenAI Function Calling 格式

**为什么选 OpenAI 兼容格式**：
- 通义千问和 DeepSeek 都支持 OpenAI 兼容的 function calling API
- 业界事实标准，学习一次到处适用
- 现有 `AiService` 使用 `openai` npm 包，天然支持 `tools` 参数

Tool 定义格式：
```typescript
interface ToolDefinition {
  type: 'function';
  function: {
    name: string;           // Tool 名称，如 'knowledge_search'
    description: string;    // Tool 描述，AI 据此决定何时调用
    parameters: JSONSchema; // 参数 Schema，AI 据此生成参数
  };
}
```

### 2.3 Agent 会话模型：Conversation 统一解析和追问

**为什么不把解析和追问分成两个独立流程**：
- 解析本身就是 Agent 的第一轮对话（用户消息 = 梦境文本，Agent 通过 Tool 调用完成解析）
- 追问是后续轮次的对话，Agent 可以继续调用 Tool 补充检索
- 统一模型避免了"解析结果如何传递给对话模块"的数据衔接问题
- 前端只需要一个对话界面，解析结果和追问回答都是 Agent 的消息

### 2.4 流式输出：Tool 调用过程 + 最终回答都走 SSE

SSE 事件类型设计：
```
// Agent 开始思考
data: {"type": "thinking", "content": "正在分析梦境中的象征..."}

// Agent 调用 Tool
data: {"type": "tool_call", "name": "knowledge_search", "arguments": {"query": "水 弗洛伊德", "school": "freudian"}}

// Tool 执行结果（摘要，不是全量）
data: {"type": "tool_result", "name": "knowledge_search", "summary": "找到 8 条相关知识片段"}

// Agent 生成最终回答（逐 token 流式）
data: {"type": "token", "content": "在弗洛伊德的理论中"}
data: {"type": "token", "content": "，水象征着..."}

// 完成
data: {"type": "done", "usage": {"promptTokens": 1200, "completionTokens": 850, "toolCalls": 3}}
```

**为什么要暴露 Tool 调用过程**：
- 用户能看到 Agent "在做什么"，增强信任感和透明度
- 前端可以展示思考步骤动画，提升等待体验
- 这是 Agent 产品的标准交互模式（参考 ChatGPT 的 "Searching..." 提示）

### 2.5 上下文窗口管理：滑动窗口 + 摘要压缩

多轮对话会导致 token 数膨胀。策略：
- 保留最近 N 轮完整消息（N=10）
- 更早的消息压缩为摘要（由 AI 生成一段总结）
- Tool 调用结果只保留摘要，不保留原始检索全文
- 系统 prompt + 梦境原文始终保留（不压缩）

**为什么不用 RAG 检索历史消息**：
- 对话轮次有限（通常 < 20 轮），滑动窗口足够
- 引入消息 RAG 增加复杂度，收益不大
- KISS 原则

### 2.6 梦境删除：软删除

Dream 实体使用 `deletedAt` 字段软删除，关联的 Conversation 和 Message 同步软删除。

**为什么软删除**：用户误删后可恢复，且统计模块可能需要历史数据。

---

## 3. 文件地图

```
src/modules/dream/
├── dream.module.ts                    # 梦境子模块声明
├── dream.controller.ts                # 梦境 CRUD 接口
├── dream.service.ts                   # 梦境业务逻辑
├── entities/
│   └── dream.entity.ts                # dreams 表
└── dto/
    ├── create-dream.dto.ts            # 创建梦境请求
    ├── update-dream.dto.ts            # 更新梦境请求
    └── dream-query.dto.ts             # 分页查询参数

src/modules/agent/
├── agent.module.ts                    # Agent 子模块声明（imports SearchModule）
├── agent.controller.ts                # Agent 交互接口（SSE）
├── agent.service.ts                   # ReAct 循环引擎 + 意图路由分发
├── interfaces/
│   └── tool.interface.ts              # Tool 接口定义
├── tools/
│   ├── tool-registry.ts               # Tool 注册中心
│   ├── knowledge-search.tool.ts       # 知识库检索 Tool
│   ├── symbol-extract.tool.ts         # 象征提取 Tool
│   ├── school-interpret.tool.ts       # 学派解析 Tool
│   └── dream-summary.tool.ts          # 综合总结 Tool
├── services/
│   ├── context-manager.service.ts     # 上下文窗口管理（滑动窗口 + 摘要）
│   ├── prompt-builder.service.ts      # 系统 Prompt 构建（含意图分类/统计/对比 Prompt）
│   ├── intent-classifier.service.ts   # LLM 意图分类器（v2.0 新增）
│   ├── statistics-pipeline.service.ts # 统计查询 Pipeline（v2.0 新增）
│   └── comparison-pipeline.service.ts # 梦境对比 Pipeline（v2.0 新增）
└── dto/
    ├── agent-event.dto.ts             # SSE 事件类型定义
    ├── tool-call.dto.ts               # Tool 调用相关 DTO
    └── intent-classification.dto.ts   # 意图分类类型定义（v2.0 新增）

src/modules/conversation/
├── conversation.module.ts             # 对话子模块声明
├── conversation.controller.ts         # 对话历史查询接口
├── conversation.service.ts            # 对话持久化 + 消息管理
├── entities/
│   ├── conversation.entity.ts         # conversations 表
│   └── message.entity.ts             # messages 表
└── dto/
    ├── send-message.dto.ts            # 发送消息请求
    └── message-response.dto.ts        # 消息响应
```

---

## 4. 对外接口（其他模块如何使用）

### AgentModule 消费的外部服务

| 来源模块 | 服务 | 用途 |
|---------|------|------|
| AIModule | `AiService.chat()` / `chatStructured()` | Agent ReAct 循环、意图分类、Pipeline LLM 调用 |
| KnowledgeModule | `RetrievalService.search()` | knowledge_search Tool 内部调用 |
| UserModule | `UserService.findById()` | 获取用户信息（用于个性化 prompt） |
| SearchModule | `StatisticsService` | 统计查询 Pipeline 复用情绪趋势/象征排行/概览统计（v2.0 新增） |
| MemoryModule | `ContextRetrievalService` | 追问时检索记忆上下文 |

### AgentModule 导出的服务

`AgentService` — 供 Controller 调用，其他模块不直接依赖 Agent。

### ConversationModule 导出的服务

`ConversationService` — 供 AgentModule 调用（持久化对话消息），也供 Controller 查询对话历史。

---

## 5. API 接口

### Dream 接口（CRUD）

| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| POST | /api/dreams | 创建梦境记录 | JWT |
| GET | /api/dreams | 获取梦境列表（分页） | JWT |
| GET | /api/dreams/:id | 获取梦境详情 | JWT |
| PATCH | /api/dreams/:id | 更新梦境 | JWT |
| DELETE | /api/dreams/:id | 软删除梦境 | JWT |

### Agent 接口（SSE）

| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| POST | /api/dreams/:dreamId/interpret | 发起梦境解析（创建 Conversation + Agent 首轮推理，SSE） | JWT |
| POST | /api/conversations/:id/messages | 追问对话（Agent 后续轮次推理，SSE） | JWT |

### Conversation 接口（查询）

| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| GET | /api/dreams/:dreamId/conversations | 获取梦境的对话列表 | JWT |
| GET | /api/conversations/:id/messages | 获取对话消息历史 | JWT |

---

## 6. 数据流

### 6.1 首次解析流程（Agent 首轮推理）

```
POST /api/dreams/:dreamId/interpret
  → AgentController.interpret(dreamId, @CurrentUser() user)
    → DreamService.findOneOwned(dreamId, userId) 获取梦境内容
    → ConversationService.createForDream(dream, userId) 创建对话会话
    → AgentService.interpretDream(dream, conversation, user) 启动 ReAct 循环
      │
      │  ┌─── ReAct 循环开始 ───┐
      │  │                       │
      │  │  Round 1: AI 决定调用 symbol_extract Tool
      │  │    → SymbolExtractTool.execute(dreamContent)
      │  │    → AI 结构化输出提取象征: ["水", "飞行", "高塔"]
      │  │    → SSE: {"type": "tool_call", ...}
      │  │    → SSE: {"type": "tool_result", ...}
      │  │
      │  │  Round 2: AI 决定调用 knowledge_search Tool（弗洛伊德）
      │  │    → KnowledgeSearchTool.execute({query: "水 飞行", school: "freudian"})
      │  │    → RetrievalService.search() 混合检索
      │  │    → SSE: {"type": "tool_call", ...}
      │  │
      │  │  Round 3: AI 决定调用 knowledge_search Tool（拉康）
      │  │    → 同上，school: "lacanian"
      │  │
      │  │  Round 4: AI 决定调用 knowledge_search Tool（周公解梦）
      │  │    → 同上，school: "zhougong"
      │  │
      │  │  Round 5: AI 认为信息充足，生成最终解析
      │  │    → SSE: {"type": "token", "content": "..."} （逐 token 流式）
      │  │
      │  └─── ReAct 循环结束 ───┘
      │
    → ConversationService.saveMessages() 持久化所有消息
    → SSE: {"type": "done", "usage": {...}}
```

### 6.2 追问对话流程（带意图路由，v2.0）

```
POST /api/conversations/:id/messages { content: "用户消息" }
  → AgentController.chat(conversationId, message, @CurrentUser() user)
    → ConversationService.createUserMessage() 持久化用户消息
    → IntentClassifier.classify(userInput, dream, history) LLM 意图分类
      │
      ├── intent = dream_follow_up（追问）
      │     → ContextRetrievalService.retrieveForConversation() 检索记忆上下文
      │     → ContextManagerService.buildContext() 构建上下文（滑动窗口）
      │     → AgentService.runLoop() 启动 ReAct 循环
      │       │  Round 1: AI 决定补充检索
      │       │    → KnowledgeSearchTool.execute(...)
      │       │  Round 2: AI 生成回答（流式）
      │       │    → SSE: {"type": "token", ...}
      │     → SSE: {"type": "done", ...}
      │
      ├── intent = statistics_query（统计查询）
      │     → StatisticsPipelineService.execute()
      │       │  1. 解析时间范围（正则映射）
      │       │  2. 调用 StatisticsService 查询数据库
      │       │  3. SSE: {"type": "tool_result", "name": "statistics_query", ...}
      │       │  4. AiService.chat() 生成自然语言总结
      │       │  5. SSE: {"type": "token", ...}
      │     → SSE: {"type": "done", ...}
      │
      └── intent = dream_comparison（梦境对比）
            → ComparisonPipelineService.execute()
              │  1. DreamService.findAll() 搜索相关梦境
              │  2. SSE: {"type": "tool_result", "name": "dream_search", ...}
              │  3. AiService.chat() 生成对比分析
              │  4. SSE: {"type": "token", ...}
            → SSE: {"type": "done", ...}
```

### 6.3 Agent 内部状态机

```
         ┌──────────────┐
         │   IDLE       │  等待用户输入
         └──────┬───────┘
                │ 用户发送消息
                ▼
         ┌──────────────┐
    ┌───→│  THINKING    │  构建 prompt，调用 AI
    │    └──────┬───────┘
    │           │ AI 返回
    │           ├── tool_call ──→ ┌──────────────┐
    │           │                 │ TOOL_CALLING  │  执行 Tool
    │           │                 └──────┬───────┘
    │           │                        │ Tool 返回结果
    │           │                        │
    │           └────────────────────────┘
    │           │
    │           └── text ──→ ┌──────────────┐
    │                        │  STREAMING   │  流式输出最终回答
    │                        └──────┬───────┘
    │                               │ 输出完成
    │                               ▼
    │                        ┌──────────────┐
    └────────────────────────│   DONE       │  持久化，等待下一轮
                             └──────────────┘
```

---

## 7. Tool 详细设计

### 7.1 Tool 接口

```typescript
/** 所有 Tool 实现此接口 */
interface AgentTool {
  /** Tool 名称（唯一标识，传给 AI 的 function name） */
  readonly name: string;

  /** Tool 描述（传给 AI，AI 据此决定何时调用） */
  readonly description: string;

  /** 参数 JSON Schema（传给 AI，AI 据此生成参数） */
  readonly parameters: Record<string, unknown>;

  /** 执行 Tool，返回结构化结果（content 追加到对话历史，summary 用于 SSE 摘要） */
  execute(args: Record<string, unknown>): Promise<AgentToolExecutionResult>;
}

interface AgentToolExecutionResult {
  content: string;
  summary: string;
  sources?: Record<string, unknown>[];
}
```

### 7.2 Tool 清单

| Tool 名称 | 描述 | 参数 | 返回 | 内部调用 |
|-----------|------|------|------|---------|
| `knowledge_search` | 从心理学知识库检索相关知识 | `query: string, school?: SchoolType, topK?: number` | 检索结果摘要（content + score + source） | `RetrievalService.search()` |
| `symbol_extract` | 从梦境文本中提取关键象征物 | `dreamContent: string` | 象征列表 JSON | `AiService.chatStructured()` + 现有 `SYMBOL_EXTRACTION_PROMPT` |
| `school_interpret` | 基于检索到的知识，以特定学派视角生成结构化解析 | `school: SchoolType, dreamContent: string, knowledgeContext: string` | 学派解析结果 JSON | `AiService.chatStructured()` + 现有 `SCHOOL_PROMPTS` |
| `dream_summary` | 综合多个学派的解析结果，生成最终总结 | `interpretations: string` | 综合总结文本 | `AiService.chat()` |

### 7.3 Tool 注册机制

```typescript
// tool-registry.ts
// 使用 NestJS DI 自动收集所有实现 AgentTool 接口的 Provider
// Agent 启动时从 Registry 获取所有 Tool 定义，传给 AI 的 tools 参数

@Injectable()
class ToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  register(tool: AgentTool): void { ... }
  getAll(): AgentTool[] { ... }
  getByName(name: string): AgentTool | undefined { ... }
  toOpenAITools(): ToolDefinition[] { ... }  // 转换为 OpenAI function calling 格式
}
```

---

## 8. AI 服务层改造（前置依赖）

Agent 架构要求 `AiService` 支持 function calling，需要对 M3 做以下扩展：

### 8.1 ChatProviderInterface 扩展

```typescript
// 在现有 ChatOptions 中新增 tools 字段
interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
  model?: string;
  tools?: ToolDefinition[];  // 新增：Tool 定义列表
}

// ChatStreamEvent 新增 tool_call 事件类型
interface ChatStreamEvent {
  type: 'token' | 'done' | 'error' | 'tool_call';  // 新增 tool_call
  // ...现有字段
  toolCall?: {              // 新增
    name: string;
    arguments: string;      // JSON 字符串
  };
}
```

### 8.2 改造范围

| 文件 | 改动 | 说明 |
|------|------|------|
| `ai-provider.interface.ts` | 扩展 `ChatOptions` 和 `ChatStreamEvent` 类型 | 新增 tools 和 tool_call 相关字段 |
| `qwen-chat.provider.ts` | `chatStream()` 传递 tools 参数，处理 tool_call 响应 | 通义千问 OpenAI 兼容 API 原生支持 |
| `deepseek-chat.provider.ts` | 同上 | DeepSeek 同样支持 |
| `ai.service.ts` | `chatStream()` 透传 tools 参数 | 改动极小，只是透传 |

**改动量评估**：每个文件改动 < 20 行，不影响现有 Embedding 和普通 Chat 功能。

---

## 9. 数据模型

### dreams 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | UUID | 主键 |
| user_id | UUID | 外键 → users.id |
| title | VARCHAR(200) | 梦境标题 |
| content | TEXT | 梦境正文 |
| emotion_tags | TEXT[] | 情绪标签数组（如 ["焦虑", "好奇"]） |
| dream_date | DATE | 梦境发生日期 |
| visibility | VARCHAR(20) | 可见性：private / public，默认 private |
| deleted_at | TIMESTAMP | 软删除时间，NULL 表示未删除 |
| created_at | TIMESTAMP | 创建时间 |
| updated_at | TIMESTAMP | 更新时间 |

### conversations 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | UUID | 主键 |
| dream_id | UUID | 外键 → dreams.id |
| user_id | UUID | 外键 → users.id |
| title | VARCHAR(200) | 对话标题（自动生成，如"梦境解析 - 2026/03/17"） |
| deleted_at | TIMESTAMP | 软删除时间 |
| created_at | TIMESTAMP | 创建时间 |
| updated_at | TIMESTAMP | 更新时间 |

### messages 表

| 字段 | 类型 | 说明 |
|------|------|------|
| id | UUID | 主键 |
| conversation_id | UUID | 外键 → conversations.id |
| role | VARCHAR(20) | 消息角色：user / assistant / system / tool |
| content | TEXT | 消息内容 |
| tool_name | VARCHAR(50) | Tool 名称（仅 role=tool 时有值） |
| tool_call_id | VARCHAR(100) | Tool 调用 ID（关联 assistant 的 tool_call 和 tool 的结果） |
| sources | JSONB | RAG 检索来源（仅 assistant/tool 消息，含 chunkId + score + source） |
| token_count | INTEGER | 该消息消耗的 Token 数 |
| deleted_at | TIMESTAMP | 软删除时间，NULL 表示未删除 |
| created_at | TIMESTAMP | 创建时间 |

**为什么 messages 表有 role=tool**：
OpenAI function calling 协议中，Tool 执行结果以 `role: "tool"` 的消息形式追加到对话历史。保持与协议一致，方便序列化/反序列化。

### 实体关系

```
User (1) ──── (N) Dream (1) ──── (N) Conversation (1) ──── (N) Message
```

> 注意：原 PRD 中的 `interpretations` 表和 `symbols` 表在 Agent 架构中不再需要独立表。
> - 解析结果就是 Conversation 中 Agent 的 assistant 消息
> - 象征提取结果存在 Message 的 content 中（role=tool 的消息）
> - 如果后续需要象征统计（M6），可以从 messages 表中聚合查询，或在 M6 阶段再加 symbols 表

---

## 10. 面试考点

**意图路由 + 多 Pipeline 混合架构（v2.0 重点）**：
- 为什么不把所有功能都做成 Agent Tool：统计查询是单步操作，走 ReAct 循环浪费推理轮次；独立 Pipeline 性能更好、更可控
- 为什么用 LLM 分类而非正则：意图分类是高风险决策，需要语义理解；正则难以覆盖自然语言的多样表达
- Fallback 策略：分类失败默认走追问，保证最坏情况等于现有行为
- 为什么在 contextRetrieval 之前分类：统计/对比 Pipeline 不需要记忆上下文，跳过可节省 200-500ms
- Pipeline 模式 vs Agent 模式的选择标准：单步确定性操作用 Pipeline，多步动态推理用 Agent

**Agent 架构（重点中的重点）**：
- Function Calling 原理：AI 不是真的"调用函数"，而是输出一个结构化的 JSON 表示"我想调用这个函数"，应用层负责实际执行并把结果喂回 AI
- ReAct 循环：Reasoning + Acting 交替进行，AI 先思考（Thought）再行动（Action），观察结果（Observation）后继续思考，直到得出最终答案
- 与 Chain 的区别：Chain 是预定义的固定流程（A→B→C），Agent 是 AI 自主决策的动态流程，更灵活但也更不可控
- 如何防止 Agent 无限循环：设置 maxIterations 上限 + 单次超时 + 总超时
- Tool 设计原则：描述要清晰（AI 靠描述决定何时调用）、参数要简单（减少 AI 出错概率）、返回要精简（节省 token）

**SSE 流式 + Agent 结合**：
- 为什么 Agent 的 Tool 调用过程也要流式推送：用户等待时间长（多轮 Tool 调用），需要实时反馈进度
- SSE 事件类型设计：不同类型（thinking/tool_call/tool_result/token/done）让前端可以差异化渲染

**上下文窗口管理**：
- 为什么需要滑动窗口：大模型有 token 上限，多轮对话 + Tool 调用结果会快速膨胀
- 摘要压缩策略：用 AI 生成历史摘要，保留关键信息，丢弃细节

**前端（轻量）**：
- Agent 思考过程可视化：展示 Tool 调用步骤（类似 ChatGPT 的 "Searching the web..." 动画）
- SSE 多事件类型处理：根据 event type 分发到不同的 UI 组件（思考动画、工具调用卡片、打字机文本）

---

## 11. 实施计划

### Stage 4a：AI 服务层扩展 + Agent 引擎（2-3 天）

**目标**：AiService 支持 function calling，Agent ReAct 循环可运行

1. 扩展 `ChatProviderInterface`，新增 tools 参数和 tool_call 事件
2. 改造 `QwenChatProvider` 和 `DeepSeekChatProvider` 支持 function calling
3. 实现 `AgentTool` 接口和 `ToolRegistry`
4. 实现 `AgentService` ReAct 循环核心逻辑
5. 单元测试：mock Tool 验证循环逻辑

### Stage 4b：Tool 实现 + Dream CRUD（2-3 天）

**目标**：4 个 Tool 全部可用，梦境 CRUD 完成

1. 实现 Dream 实体、Service、Controller
2. 实现 `KnowledgeSearchTool`（调用现有 RetrievalService）
3. 实现 `SymbolExtractTool`（复用现有 SYMBOL_EXTRACTION_PROMPT）
4. 实现 `SchoolInterpretTool`（复用现有 SCHOOL_PROMPTS）
5. 实现 `DreamSummaryTool`
6. 集成测试：Agent 调用 Tool 完成一次完整解析

### Stage 4c：对话持久化 + SSE 接口（2-3 天）

**目标**：全链路可用，前端可对接

1. 实现 Conversation 和 Message 实体、Service
2. 实现 `ContextManagerService` 上下文窗口管理
3. 实现 `AgentController` SSE 接口（解析 + 追问）
4. 实现 `ConversationController` 历史查询接口
5. 端到端测试：从创建梦境到解析到追问的完整流程

### Stage 4d：Prompt 优化 + 稳定性（1-2 天）

**目标**：Agent 行为稳定可控

1. 优化系统 Prompt，引导 Agent 按预期顺序调用 Tool
2. 添加 Agent 行为护栏（maxIterations、单次超时、总超时）
3. 异常处理：Tool 执行失败时 Agent 的降级策略
4. 日志完善：关键链路日志覆盖

