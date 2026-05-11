# DreamScope — AI 梦境解析平台

基于专业心理学知识库的 AI 多流派梦境解析平台。融合弗洛伊德精神分析、拉康结构精神分析、周公解梦传统，通过 RAG 检索增强生成技术，提供有理论依据、可追溯来源的多视角梦境解读。

当前后端的 M4 已按 Agent 架构落地，核心目录为 dream/、conversation/、agent/，不再继续沿用固定 Pipeline 模块。

## 核心价值

| 价值点 | 描述 |
|--------|------|
| 多流派并行解析 | 同一梦境同时获得弗洛伊德/拉康/周公解梦三种视角解读 |
| 知识可追溯 | 每段解析标注引用来源，可查看原始理论文献 |
| 深度对话追问 | 多轮追问，系统动态检索知识库补充回答 |
| 个人象征图谱 | 自动构建用户梦境象征图谱，发现潜意识主题 |

## 技术栈

| 层级 | 技术 | 选型理由 |
|------|------|---------|
| 后端框架 | NestJS + TypeScript | 模块化架构、依赖注入、类型安全 |
| ORM | TypeORM | 装饰器风格与 NestJS 一致 |
| 数据库 | PostgreSQL + pgvector | 向量检索 + tsvector 全文搜索 + JSONB |
| 缓存 | Redis | KV 缓存、TTL、发布订阅 |
| 前端 | Vue 3 + Pinia + Vite | Composition API、TypeScript 友好 |
| AI 模型 | 通义千问 / DeepSeek / 智谱 GLM | 策略模式多模型适配、降级容灾 |
| 部署 | Docker Compose + Nginx | 一键编排、HTTPS 终止 |

## 系统架构

```
┌─────────────────────────────────────────────────┐
│  Vue 3 + TypeScript + Pinia + Vue Router        │
│  SSE 流式渲染 | 对话 UI | RAG 来源可视化         │
└────────────────────────┬────────────────────────┘
                         │ HTTPS
                         ▼
┌─────────────────────────────────────────────────┐
│  Nginx 反向代理 — HTTPS 终止 | 路由分发           │
└────────────────────────┬────────────────────────┘
                         ▼
┌─────────────────────────────────────────────────┐
│  NestJS 应用层                                   │
│  ┌────────┐ ┌────────┐ ┌────────┐ ┌──────────┐ │
│  │ Auth   │ │ Dream  │ │ Search │ │ Agent    │ │
│  └───┬────┘ └───┬────┘ └───┬────┘ └────┬─────┘ │
│      └──────────┴──────────┴────────────┘       │
│  ┌──────────────────────────────────────┐       │
│  │  AI Service (策略模式) | Knowledge   │       │
│  │  Engine (RAG 混合检索)               │       │
│  └──────────────────────────────────────┘       │
│  统一响应 | 异常过滤器 | 限流 | Swagger           │
└──────────┬──────────────────┬───────────────────┘
           ▼                  ▼
┌────────────────┐  ┌────────────────┐
│  PostgreSQL    │  │    Redis       │
│  + pgvector    │  │  缓存 + 会话    │
└────────────────┘  └────────────────┘
```

## 项目结构

```
src/
├── main.ts                          # 入口
├── app.module.ts                    # 根模块
├── common/                          # 公共：DTO、过滤器、守卫、装饰器、拦截器
├── config/                          # 配置：database / jwt
└── modules/
    ├── auth/                        # M1: 认证（注册/登录/双 Token）
    ├── user/                        # M1: 用户信息管理
    ├── knowledge/                   # M2: 知识库引擎（分块/Embedding/混合检索）
    ├── ai/                          # M3: AI 服务（多模型策略/降级链/Token 计数）
    ├── dream/                       # M4: 梦境记录 CRUD
    ├── agent/                       # M4: Agent 引擎（ReAct 循环/Tool 调用/SSE 流式）
    ├── conversation/                # M4: 对话管理（多轮上下文/消息持久化）
    ├── memory/                      # M5: 分层记忆（Profile/Collection/Summary/Media/评测）
    └── search/                      # M6: 全文搜索 + 统计仪表盘 + 日历 + 导出
```

## 核心流程 — 梦境解析 Agent

```
用户提交梦境
    ↓
Step 1: 象征提取 — AI 结构化输出，提取关键象征物
    ↓
Step 2: 并行 RAG 检索
    ┌──────────┐ ┌──────────┐ ┌──────────┐
    │弗洛伊德库 │ │ 拉康知识库 │ │周公解梦库 │
    │ BM25+Vec │ │ BM25+Vec │ │ BM25+Vec │
    └────┬─────┘ └────┬─────┘ └────┬─────┘
         └────────────┼────────────┘
                      ▼
              RRF 融合排序
    ↓
Step 3: Rerank 重排序 — 交叉编码打分 → Top-K
    ↓
Step 4: 多流派 Prompt 组装 — 检索结果 + 流派角色设定 + 梦境文本
    ↓
Step 5: AI 生成 (SSE 流式) — 结构化 JSON 输出
    ↓
Step 6: 持久化 — 解析结果 + 象征词频更新
```

## 数据库设计

### ER 关系

```
User (1) ──── (N) Dream (1) ──── (N) Conversation (1) ──── (N) Message
User (1) ──── (1) UserProfile
User (1) ──── (N) UserMemoryItem
User (1) ──── (N) UserMediaMemory
Conversation (1) ──── (0..1) ConversationSummary
KnowledgeBase (1) ──── (N) Document (1) ──── (N) DocumentChunk [embedding + bm25_tokens]
```

> v2.0 变更：去掉了 Interpretation 和 Symbol 独立实体。解析结果作为 assistant 消息存储在 Message 中，
> 象征词作为 text[] 数组直接存储在 Dream.symbols 字段，通过 unnest + GROUP BY 聚合统计。

### 核心表

| 表 | 核心字段 | 说明 |
|----|---------|------|
| users | id, phone, password, nickname | bcrypt 加密，手机号唯一索引 |
| dreams | id, user_id, title, content, emotion_tags, symbols, dream_date | 情绪标签数组、象征词数组、可见性 |
| conversations | id, dream_id, user_id, title | 直接关联 Dream，每次解析生成一个会话 |
| messages | id, conversation_id, dream_id, role, content, sources, tool_name | role: user/assistant/tool |
| refresh_tokens | id, user_id, token_hash, expires_at | bcrypt 哈希存储 |
| knowledge_bases | id, name, school, description | 按流派组织 |
| documents | id, knowledge_base_id, title, content, file_type | txt/md/pdf |
| document_chunks | id, document_id, content, embedding, bm25_tokens, metadata | VECTOR(1024) + TSVECTOR |
| user_profiles | id, user_id, structured_facts | 用户结构化事实记忆 |
| user_memory_items | id, user_id, content, importance, embedding | 长期记忆条目 |
| conversation_summaries | id, conversation_id, summary | 对话摘要（自动生成） |

### 索引策略

| 表 | 索引 | 类型 | 用途 |
|----|------|------|------|
| document_chunks | embedding | HNSW | 向量近似最近邻 |
| document_chunks | bm25_tokens | GIN | BM25 全文检索 |
| dreams | user_id + created_at | B-Tree | 用户梦境列表 |
| dreams | content (tsvector) | GIN | 梦境全文搜索 |
| users | phone | UNIQUE B-Tree | 登录查询 |

## API 概览

### 认证 (M1)

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /auth/register | 用户注册 |
| POST | /auth/login | 用户登录 |
| POST | /auth/refresh | 刷新 Token |
| GET | /users/me | 获取当前用户 |
| PATCH | /users/me | 更新个人资料 |

### 知识库 (M2)

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /knowledge-bases | 创建知识库 |
| POST | /knowledge-bases/:id/documents | 上传文档 |
| POST | /knowledge/retrieve | 执行检索（调试） |

### 梦境解析 (M4)

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /dreams | 创建梦境 |
| GET | /dreams | 梦境列表（分页） |
| GET | /dreams/:id | 梦境详情 |
| POST | /dreams/:id/interpret | 发起 Agent 解析（SSE 流式） |
| GET | /dreams/:id/conversations | 获取梦境的对话列表 |
| POST | /conversations/:id/messages | 追问发送消息（SSE 流式） |
| GET | /conversations/:id/messages | 获取对话消息历史 |

### 搜索与统计 (M6)

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | /search | 全文搜索梦境和消息 |
| GET | /statistics/overview | 总览数据 |
| GET | /statistics/emotions | 情绪趋势 |
| GET | /statistics/symbols | 高频象征排行 |
| GET | /calendar | 月度日历数据 |
| POST | /export/json | 请求 JSON 导出 |
| GET | /export/download/:fileId | 下载导出文件 |

## 关键技术决策

| 决策 | 选择 | 理由 |
|------|------|------|
| 向量检索 | pgvector | 10 万级数据量胜任，同库混合查询，零额外运维（[ADR-001](./docs/adr/001-vector-search-pgvector.md)） |
| 检索策略 | BM25 + pgvector + RRF | 混合检索对象征名称等关键词查询召回率更高 |
| 流式协议 | SSE | 单向推送场景更轻量，HTTP 兼容性好（[ADR-002](./docs/adr/002-sse-over-websocket.md)） |
| 多模型适配 | 策略模式 | 新增模型不改业务代码，符合开闭原则 |
| 认证方案 | JWT (access + refresh) | 无状态、前后端分离友好 |

## 错误处理

| 级别 | 场景 | 处理策略 |
|------|------|---------|
| Fatal | 数据库/Redis 不可用 | 503，记录错误日志 |
| Error | AI 全部降级失败 | 502，记录模型调用详情 |
| Warn | 主模型超时 | 透明降级到备用模型，用户无感知 |
| Warn | 检索结果为空 | AI 仍生成解析，标注"无知识库引用" |
| Info | 单个知识库超时 | 返回其他知识库结果，缺失流派标注"检索超时" |

辅助功能（象征词频更新、缓存写入、统计更新）失败不阻断核心解析流程。

## 缓存策略

Cache-Aside 模式，Redis 缓存：

| 场景 | Key 格式 | TTL |
|------|---------|-----|
| 象征解析 | `symbol:{name}:{school}` | 24h |
| 检索结果 | `search:{query_hash}` | 1h |
| 用户信息 | `user:{id}` | 30min |

数据变更时主动删除对应缓存（write-through invalidation）。

## 安全措施

| 威胁 | 防护 |
|------|------|
| 暴力破解 | @nestjs/throttler 限流 |
| SQL 注入 | TypeORM 参数化查询 |
| XSS | 输入过滤 + 输出转义 |
| AI 接口滥用 | 独立限流，每用户每日上限 |

## 快速开始

```bash
# 安装依赖
npm install

# 首次初始化数据库扩展（pgcrypto / pgvector / pg_trgm）
npm run db:init

# 开发模式
npm run start:dev

# 生产构建
npm run build && npm run start:prod

# 运行记忆/RAG 离线评测
npm run memory:evaluate -- <userId> <datasetId> [limitItems]

# Docker 一键部署
docker-compose up -d
```

说明：
- `npm run db:init` 需要目标 PostgreSQL 具备对应扩展能力；如果执行 `CREATE EXTENSION vector` 仍失败，说明你的 PostgreSQL 实例还没有安装 `pgvector` 服务端扩展包，不是 Node 依赖问题。
- 首次执行 `db:init` 时，如果业务表还不存在，脚本会先创建扩展并跳过索引；等应用完成 `synchronize` 建表后，再执行一次 `npm run db:init` 即可补齐索引。

## 文档索引

| 文档 | 说明 |
|------|------|
| [PRD.md](./docs/PRD.md) | 产品需求文档（用户画像、功能需求、验收标准） |
| [ARCHITECTURE.md](./docs/ARCHITECTURE.md) | 完整技术架构（选型分析、数据库设计、流程设计、部署方案） |
| [MODULES.md](./docs/MODULES.md) | 模块拆解（目录结构、API 接口、依赖关系、协作规则） |
| [IMPLEMENTATION_PLAN.md](./docs/IMPLEMENTATION_PLAN.md) | 分阶段实施计划（7 个 Stage、风险评估、里程碑检查点） |
| [分层记忆与混合检索方案](./docs/分层记忆与混合检索方案.md) | 用户长期记忆、结构化事实、多模态检索、缓存与评测方案草案 |
| [记忆系统数据库与模块设计](./docs/记忆系统数据库与模块设计.md) | 记忆系统表结构、模块拆分、最小接口和集成点设计 |
| [记忆评测与缓存观测](./docs/记忆评测与缓存观测.md) | 评测数据集、离线评测运行、缓存观测与 trace 指标说明 |
| [ADR 目录](./docs/adr/) | 架构决策记录（pgvector 选型、SSE 协议选择等） |



