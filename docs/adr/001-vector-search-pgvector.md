# ADR-001: 向量检索方案选择 pgvector

> 状态：Accepted
> 日期：2026-03-12
> 决策者：DreamScope 团队

## Context（背景）

DreamScope 的 RAG 引擎需要向量检索能力来实现语义相似度匹配。行业中有两类方案：独立向量数据库（Milvus/Qdrant/Weaviate）和关系型数据库向量扩展（pgvector）。

需要在检索性能、运维成本、架构复杂度之间做出权衡。

## Decision（决策）

选择 pgvector（PostgreSQL 扩展）作为向量检索方案。

## Rationale（理由）

1. **数据规模适配**：知识库文档分块预估 10 万级，pgvector 完全胜任
2. **运维成本低**：复用 PostgreSQL，无需额外部署和监控向量数据库
3. **混合查询优势**：pgvector + tsvector 同库，BM25 + 向量的 RRF 融合可在 SQL 层完成，大幅降低架构复杂度
4. **事务一致性**：文档入库时分块 + Embedding + 元数据在同一事务中，强一致
5. **HNSW 索引**：pgvector 0.5+ 支持 HNSW，10 万级数据量下性能与专用向量库差异可忽略

## Consequences（影响）

**正面**：
- 基础设施组件减少，运维简单
- 混合检索实现更简洁
- 数据一致性有保障

**负面**：
- 向量检索与 OLTP 共享数据库资源，高并发时可能互相影响
- 索引调优空间不如专用向量库

## Migration Trigger（迁移触发条件）

任一满足即考虑迁移到独立向量库：
- 向量数据量超过 500 万条
- 单次检索 P99 延迟超过 200ms
- 需要多租户物理隔离

## 架构预留

通过 `VectorRetriever` 接口隔离具体实现，迁移时只需新增实现类，无需改动业务代码。详见 ARCHITECTURE.md 1.3 节。
