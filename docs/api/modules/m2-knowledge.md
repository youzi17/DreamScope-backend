# M2: 知识库引擎模块 + M3-Embedding 前置

> 版本：v1.0 | 状态：已实现 ✅

---

## 1. 模块职责

**AI 模块（Embedding 部分）**：封装文本向量化接口，屏蔽具体模型差异，供知识库引擎调用。

**knowledge 模块**：知识库和文档的管理、文档分块、Embedding 入库、混合检索（BM25 + pgvector + RRF）、Rerank 重排序。

---

## 2. 关键设计决策

### 2.1 为什么先做 AI-Embedding，再做知识库引擎

知识库引擎的文档入库流程依赖 `EmbeddingService.embed()`，必须先有这个接口，知识库引擎才能开发和测试。AI 模块的 Chat/Stream 部分可以和知识库引擎并行开发。

### 2.2 向量检索选 pgvector 而非独立向量库

见架构文档 §1.3。核心原因：本项目文档分块预估 10 万级，pgvector HNSW 索引完全胜任；同库查询避免跨库 JOIN；BM25（tsvector）和向量检索在同一个 PostgreSQL 实例内完成，RRF 融合可在应用层简单实现。

### 2.3 混合检索：为什么不只用向量检索

纯向量检索对"水"、"飞行"这类象征名称的精确匹配效果差（语义相近但词不同的文档排名更高）。BM25 关键词检索对精确词匹配更准。两路结果用 RRF 融合，取长补短。

### 2.4 分块策略：为什么要多种策略

- **固定长度**：实现简单，适合结构均匀的文档
- **按段落**：保留语义完整性，适合书籍、论文
- **递归分块**：先按大分隔符（章节）切，再按小分隔符（段落、句子）切，自适应文档结构

策略通过接口抽象，上传文档时由调用方指定，不影响其他代码。

### 2.5 Embedding 批量生成：为什么要控制并发

API 有 QPS 限制，批量生成时需要分批（每批 20 条）+ 并发控制（最多 3 个并发请求），避免触发限流。

### 2.6 Rerank：为什么在 RRF 之后

RRF 融合后的 Top-K（如 20 条）再送 Rerank，而不是对全量结果 Rerank。原因：Rerank 模型调用有延迟和费用，只对候选集做精排，不对全量做。

---

## 3. 文件地图

```
src/modules/ai/
├── ai.module.ts                      # 模块声明，全局导出 EmbeddingService
├── services/
│   └── embedding.service.ts          # 文本向量化，批量生成，并发控制
└── providers/
    └── ai-provider.interface.ts      # 统一 Provider 接口（embed + chat，Stage 3 补充 chat）

src/modules/knowledge/
├── knowledge.module.ts               # 模块声明，imports AIModule
├── controllers/
│   ├── knowledge-base.controller.ts  # 知识库 CRUD
│   └── document.controller.ts        # 文档上传、列表、删除、检索调试
├── services/
│   ├── knowledge-base.service.ts     # 知识库 CRUD 业务逻辑
│   ├── document.service.ts           # 文档管理 + 入库 Pipeline 编排
│   ├── chunking.service.ts           # 分块策略选择与执行
│   ├── embedding.service.ts          # 调用 AI 模块生成 Embedding（包装层）
│   ├── retrieval.service.ts          # 混合检索主入口（BM25 + 向量 + RRF）
│   └── rerank.service.ts             # Rerank 重排序
├── entities/
│   ├── knowledge-base.entity.ts      # knowledge_bases 表
│   ├── document.entity.ts            # documents 表（含软删除）
│   └── document-chunk.entity.ts      # document_chunks 表（含 embedding + tsvector）
├── dto/
│   ├── create-knowledge-base.dto.ts
│   ├── upload-document.dto.ts
│   └── retrieval-result.dto.ts       # 检索结果（含来源 + 相似度分数）
└── strategies/
    ├── chunking/
    │   ├── chunking-strategy.interface.ts
    │   ├── fixed-length.strategy.ts
    │   ├── paragraph.strategy.ts
    │   └── recursive.strategy.ts
    └── retrieval/
        ├── bm25-retriever.ts
        ├── vector-retriever.ts
        └── rrf-fusion.ts
```

---

## 4. 对外接口（其他模块如何使用）

### KnowledgeModule 导出 RetrievalService

InterpretationModule（Stage 4）调用检索：

```
// 在 imports 中引入 KnowledgeModule
const results = await this.retrievalService.search(query, { school: 'freudian', topK: 10 });
// results: RetrievalResult[]，每条含 content + score + sourceId
```

### AIModule 导出 EmbeddingService

KnowledgeModule 内部使用，外部模块不直接调用 EmbeddingService。

---

## 5. API 接口

| 方法 | 路径 | 说明 | 鉴权 |
|------|------|------|------|
| GET | /api/knowledge-bases | 获取知识库列表 | JWT |
| POST | /api/knowledge-bases | 创建知识库 | JWT |
| GET | /api/knowledge-bases/:id | 获取知识库详情 | JWT |
| POST | /api/knowledge-bases/:id/documents | 上传文档（文本内容） | JWT |
| GET | /api/knowledge-bases/:id/documents | 获取文档列表 | JWT |
| DELETE | /api/documents/:id | 软删除文档 | JWT |
| POST | /api/knowledge/retrieve | 执行检索（调试用） | JWT |

---

## 6. 数据流

### 文档入库 Pipeline
```
POST /knowledge-bases/:id/documents { title, content, chunkingStrategy }
  → DocumentService.upload()
    → 选择分块策略（ChunkingService）
    → 生成分块列表
    → 批量 Embedding 生成（EmbeddingService，分批 + 并发控制）
    → 批量写入 document_chunks（embedding + tsvector）
    → 更新 document.chunkCount
  → 返回文档信息
```

### 混合检索流程
```
POST /knowledge/retrieve { query, school, topK }
  → RetrievalService.search()
    → 并行执行：
        BM25Retriever.search(query)    → Top-20（tsvector 全文检索）
        VectorRetriever.search(query)  → Top-20（pgvector HNSW）
    → RrfFusion.merge(bm25Results, vectorResults) → Top-20
    → RerankService.rerank(query, top20) → Top-K（精排）
  → 返回 RetrievalResult[]（含 content + score + chunkId + documentId）
```

---

## 7. 面试考点

**后端（重点）**：
- Embedding 原理：文本 → 高维向量，余弦相似度衡量语义距离。为什么余弦而非欧氏距离？高维空间欧氏距离失效（维度灾难），余弦只看方向不看长度，对文本更合适。
- HNSW 索引：分层图结构，每层是上层的子集，查询时从顶层粗定位到底层精确搜索。参数 `m`（每个节点的连接数）和 `ef_construction`（构建时的候选集大小）影响精度和速度。
- BM25 vs TF-IDF：BM25 加了词频饱和（词出现 100 次不比 10 次好太多）和文档长度归一化，更适合长文档。
- RRF 公式：`score = Σ 1/(k + rank_i)`，k=60 是经验值，防止排名靠前的结果权重过大。
- 为什么分批 Embedding：API QPS 限制 + 单次请求 token 上限，分批 + 并发控制是标准工程实践。

**前端（轻量）**：
- 文档上传进度：大文档入库是异步操作（Embedding 生成耗时），前端需要轮询或 SSE 获取进度状态。
- 检索来源可视化：每条检索结果带 `score` 和 `sourceId`，前端展示时高亮引用来源，增强可信度。
