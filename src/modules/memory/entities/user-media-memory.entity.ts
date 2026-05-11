import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { vectorTransformer } from '../../../common/types/vector.type';

export type MediaMemoryType = 'image' | 'audio' | 'file';

@Entity('user_media_memories')
@Index('idx_user_media_memories_user_id', ['userId'])
@Index('idx_user_media_memories_conversation_id', ['conversationId'])
export class UserMediaMemory {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '用户 ID' })
  userId!: string;

  @Column({ type: 'uuid', nullable: true, comment: '来源会话 ID' })
  conversationId!: string | null;

  @Column({ type: 'uuid', nullable: true, comment: '来源消息 ID' })
  messageId!: string | null;

  @Column({ type: 'varchar', length: 20, comment: '媒体类型' })
  mediaType!: MediaMemoryType;

  @Column({ type: 'varchar', length: 1000, comment: 'OSS 地址' })
  ossUrl!: string;

  @Column({ type: 'text', nullable: true, comment: '媒体内容描述' })
  caption!: string | null;

  @Column({ type: 'text', nullable: true, comment: '媒体与文本的关系说明' })
  relationText!: string | null;

  @Column({ type: 'text', nullable: true, comment: 'OCR 文本' })
  ocrText!: string | null;

  @Column({
    type: 'jsonb',
    default: () => "'[]'::jsonb",
    comment: '标签与实体',
  })
  tagsJson!: unknown[];

  @Column({
    type: 'text',
    nullable: true,
    comment: '多模态记忆向量（pgvector 未安装时降级为 text）',
  })
  embedding!: string | null;

  @Column({
    type: 'tsvector',
    nullable: true,
    select: false,
    comment: '全文检索字段',
  })
  tsvector!: string | null;

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt!: Date;
}
