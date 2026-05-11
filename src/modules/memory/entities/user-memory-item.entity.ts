import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';
import { vectorTransformer } from '../../../common/types/vector.type';

export type MemoryItemType =
  | 'preference'
  | 'experience'
  | 'constraint'
  | 'goal'
  | 'theme';

export type MemoryItemStatus = 'active' | 'superseded' | 'expired';

@Entity('user_memory_items')
@Index('idx_user_memory_items_user_id', ['userId'])
@Index('idx_user_memory_items_user_status_type', ['userId', 'status', 'memoryType'])
@Index('idx_user_memory_items_valid_to', ['validTo'])
export class UserMemoryItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '用户 ID' })
  userId!: string;

  @Column({ type: 'varchar', length: 30, comment: '记忆类型' })
  memoryType!: MemoryItemType;

  @Column({ type: 'varchar', length: 20, default: 'active', comment: '记忆状态' })
  status!: MemoryItemStatus;

  @Column({ type: 'varchar', length: 200, nullable: true, comment: '记忆标题' })
  title!: string | null;

  @Column({ type: 'text', comment: '记忆文本' })
  content!: string;

  @Column({
    type: 'jsonb',
    default: () => "'{}'::jsonb",
    comment: '半结构化补充字段',
  })
  jsonPayload!: Record<string, unknown>;

  @Column({
    type: 'decimal',
    precision: 4,
    scale: 3,
    default: 0.7,
    comment: '提炼置信度',
  })
  confidence!: string;

  @Column({ type: 'uuid', nullable: true, comment: '来源消息 ID' })
  sourceMessageId!: string | null;

  @Column({ type: 'uuid', nullable: true, comment: '来源会话 ID' })
  sourceConversationId!: string | null;

  @Column({ type: 'timestamptz', nullable: true, comment: '生效开始时间' })
  validFrom!: Date | null;

  @Column({ type: 'timestamptz', nullable: true, comment: '生效结束时间' })
  validTo!: Date | null;

  @Column({
    type: 'text',
    nullable: true,
    comment: '长期记忆向量（pgvector 未安装时降级为 text）',
  })
  embedding!: string | null;

  @Column({
    type: 'tsvector',
    nullable: true,
    select: false,
    comment: '全文检索字段',
  })
  tsvector!: string | null;

  @Column({ type: 'timestamptz', nullable: true, comment: '最近命中时间' })
  lastAccessedAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt!: Date;
}
