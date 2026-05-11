import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { KnowledgeBase } from './entities/knowledge-base.entity';
import { Document } from './entities/document.entity';
import { DocumentChunk } from './entities/document-chunk.entity';
import { KnowledgeBaseService } from './services/knowledge-base.service';
import { DocumentService } from './services/document.service';
import { ChunkingService } from './services/chunking.service';
import { RetrievalService } from './services/retrieval.service';
import { BM25Retriever } from './strategies/retrieval/bm25-retriever';
import { VectorRetriever } from './strategies/retrieval/vector-retriever';
import { KnowledgeBaseController } from './controllers/knowledge-base.controller';
import { DocumentController } from './controllers/document.controller';
import { RetrievalController } from './controllers/retrieval.controller';

/**
 * 知识库模块
 *
 * 提供知识库管理、文档入库、混合检索等功能。
 *
 * 模块依赖：
 * - AIModule（全局，提供 EmbeddingService）
 *
 * 导出服务：
 * - RetrievalService：供 InterpretationModule（Stage 4）调用
 *
 * 设计决策：
 * - 使用 TypeORM 管理数据库实体
 * - 分块策略使用策略模式，方便扩展
 * - 检索策略使用策略模式，支持多种检索方式
 */
@Module({
  imports: [TypeOrmModule.forFeature([KnowledgeBase, Document, DocumentChunk])],
  controllers: [
    KnowledgeBaseController,
    DocumentController,
    RetrievalController,
  ],
  providers: [
    // 服务
    KnowledgeBaseService,
    DocumentService,
    ChunkingService,
    RetrievalService,
    // 检索器
    BM25Retriever,
    VectorRetriever,
  ],
  exports: [RetrievalService],
})
export class KnowledgeModule {}
