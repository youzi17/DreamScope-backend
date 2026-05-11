import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Conversation } from './conversation.entity';

@Entity('messages')
export class Message {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '所属会话 ID' })
  conversationId!: string;

  /**
   * 冗余的梦境 ID
   *
   * 为什么冗余？搜索时避免 messages → conversations → dreams 多级 JOIN。
   * 由 ConversationService 创建消息时自动填充。
   */
  @Column({ type: 'uuid', nullable: true, comment: '所属梦境 ID（冗余，避免搜索多级 JOIN）' })
  dreamId!: string | null;

  @ManyToOne(() => Conversation, (conversation) => conversation.messages, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'conversationId' })
  conversation!: Conversation;

  @Column({ length: 20, comment: '消息角色：user / assistant / tool' })
  role!: 'user' | 'assistant' | 'tool';

  @Column({ type: 'text', comment: '消息内容' })
  content!: string;

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '工具名称' })
  toolName!: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true, comment: '工具调用 ID' })
  toolCallId!: string | null;

  @Column({ type: 'jsonb', nullable: true, comment: '检索来源或扩展元数据' })
  sources!: Record<string, unknown>[] | null;

  @Column({ type: 'integer', nullable: true, comment: '消息 Token 数' })
  tokenCount!: number | null;

  @DeleteDateColumn({
    type: 'timestamptz',
    nullable: true,
    comment: '软删除时间',
  })
  deletedAt!: Date | null;

  @CreateDateColumn({ comment: '创建时间' })
  createdAt!: Date;
}
