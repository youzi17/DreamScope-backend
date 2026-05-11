import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  OneToMany,
} from 'typeorm';
import { Document } from './document.entity';

/**
 * 知识库实体
 *
 * 知识库是文档的容器，每个知识库对应一个特定的领域或主题。
 * 例如：弗洛伊德学派知识库、荣格学派知识库。
 *
 * 设计决策：
 * - 使用 UUID 主键，方便分布式场景
 * - name 和 description 用于前端展示
 * - school 字段用于按心理学派筛选（freudian、jungian 等）
 */
@Entity('knowledge_bases')
export class KnowledgeBase {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ length: 100, comment: '知识库名称' })
  name!: string;

  @Column({ type: 'text', nullable: true, comment: '知识库描述' })
  description!: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
    comment: '心理学派标签（freudian、jungian 等）',
  })
  school!: string | null;

  @Column({ default: 0, comment: '文档数量' })
  documentCount!: number;

  @CreateDateColumn({ comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ comment: '最后更新时间' })
  updatedAt!: Date;

  // 关联关系
  @OneToMany(() => Document, (doc) => doc.knowledgeBase)
  documents!: Document[];
}
