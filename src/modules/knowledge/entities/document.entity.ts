import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from 'typeorm';
import { KnowledgeBase } from './knowledge-base.entity';
import { DocumentChunk } from './document-chunk.entity';

/**
 * 文档实体
 *
 * 文档是知识库中的基本单元，代表一个完整的文本内容。
 * 文档会被分块（Chunk）后存入 document_chunks 表。
 *
 * 设计决策：
 * - 软删除：使用 deletedAt 字段，而非物理删除，防止用户误删无法恢复
 * - chunkCount 字段：缓存分块数量，避免每次都 COUNT 查询
 * - content 字段：存储原始文档内容，方便后续重新分块
 */
@Entity('documents')
export class Document {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 200, comment: '文档标题' })
  title!: string;

  @Column({ type: 'text', comment: '文档原始内容' })
  content!: string;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
    comment: '分块策略（fixed、paragraph、recursive）',
  })
  chunkingStrategy!: string | null;

  @Column({ default: 0, comment: '分块数量' })
  chunkCount!: number;

  // 软删除字段
  @Column({ type: 'timestamp', nullable: true, comment: '软删除时间' })
  deletedAt!: Date | null;

  @CreateDateColumn({ comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ comment: '最后更新时间' })
  updatedAt!: Date;

  // 关联关系
  @Column({ type: 'uuid' })
  knowledgeBaseId!: string;

  @ManyToOne(() => KnowledgeBase, (kb) => kb.documents)
  @JoinColumn({ name: 'knowledgeBaseId' })
  knowledgeBase!: KnowledgeBase;

  @OneToMany(() => DocumentChunk, (chunk) => chunk.document)
  chunks!: DocumentChunk[];

  // 便捷方法：判断是否已删除
  get isDeleted(): boolean {
    return this.deletedAt !== null;
  }
}
