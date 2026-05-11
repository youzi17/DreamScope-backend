import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { Document } from './document.entity';
import { vectorTransformer } from '../../../common/types/vector.type';

/**
 * 文档分块实体
 *
 * 文档分块是检索的基本单元。每个分块包含：
 * - 文本内容（content）
 * - Embedding 向量（embedding）
 * - 全文检索向量（tsvector，用于 BM25 检索）
 *
 * 设计决策：
 * - 使用 pgvector 扩展存储向量，而非独立向量库
 * - 原因：本项目文档分块预估 10 万级，pgvector HNSW 索引完全胜任
 * - 同库查询避免跨库 JOIN，BM25 和向量检索在同一 PostgreSQL 实例内完成
 *
 * 索引设计：
 * - HNSW 索引：用于向量相似度检索（pgvector 自动创建）
 * - GIN 索引：用于 tsvector 全文检索（需手动创建 migration）
 */
@Entity('document_chunks')
@Index('idx_document_chunks_document_id', ['documentId'])
export class DocumentChunk {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'text', comment: '分块文本内容' })
  content!: string;

  /**
   * Embedding 向量
   *
   * 当前用 text 类型存储序列化后的向量字符串（pgvector 未安装时的降级方案）。
   * 安装 pgvector 后需执行：
   *   ALTER TABLE document_chunks ALTER COLUMN embedding TYPE vector USING embedding::vector;
   * 并将此处类型改回 { type: 'vector', transformer: vectorTransformer } as never
   */
  @Column({
    type: 'text',
    nullable: true,
    comment: 'Embedding 向量（1024 维，序列化为 JSON 字符串）',
  })
  embedding!: string | null;

  /**
   * 全文检索向量
   *
   * 使用 PostgreSQL tsvector 类型存储。
   * 用于 BM25 全文检索，支持中文分词。
   *
   * select: false - 默认不查询，tsvector 只用于全文检索
   */
  @Column({
    type: 'tsvector',
    nullable: true,
    select: false,
    comment: '全文检索向量（用于 BM25 检索）',
  })
  tsvector!: string | null;

  @Column({ type: 'int', comment: '分块序号（从 0 开始）' })
  chunkIndex!: number;

  @CreateDateColumn({ comment: '创建时间' })
  createdAt!: Date;

  // 关联关系
  @Column({ type: 'uuid' })
  documentId!: string;

  @ManyToOne(() => Document, (doc) => doc.chunks)
  @JoinColumn({ name: 'documentId' })
  document!: Document;
}
