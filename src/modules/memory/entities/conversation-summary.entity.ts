import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

@Entity('conversation_summaries')
@Index('uq_conversation_summaries_conversation_id', ['conversationId'], {
  unique: true,
})
@Index('idx_conversation_summaries_user_id', ['userId'])
@Index('idx_conversation_summaries_dream_id', ['dreamId'])
export class ConversationSummary {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '会话 ID' })
  conversationId!: string;

  @Column({ type: 'uuid', nullable: true, comment: '冗余梦境 ID' })
  dreamId!: string | null;

  @Column({ type: 'uuid', comment: '用户 ID' })
  userId!: string;

  @Column({ type: 'text', comment: '会话摘要文本' })
  summaryText!: string;

  @Column({
    type: 'jsonb',
    default: () => "'{}'::jsonb",
    comment: '结构化摘要',
  })
  summaryJson!: Record<string, unknown>;

  @Column({ type: 'int', default: 0, comment: '已覆盖消息数' })
  coveredMessageCount!: number;

  @Column({ type: 'int', default: 1, comment: '摘要版本' })
  version!: number;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
    comment: '摘要更新方，如 agent / job / manual',
  })
  updatedBy!: string | null;

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt!: Date;
}
