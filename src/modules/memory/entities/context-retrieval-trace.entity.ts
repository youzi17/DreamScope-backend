import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('context_retrieval_traces')
@Index('idx_context_retrieval_traces_user_created', ['userId', 'createdAt'])
@Index('idx_context_retrieval_traces_conversation_id', ['conversationId'])
export class ContextRetrievalTrace {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '用户 ID' })
  userId!: string;

  @Column({ type: 'uuid', nullable: true, comment: '会话 ID' })
  conversationId!: string | null;

  @Column({ type: 'varchar', length: 1000, comment: '查询文本' })
  query!: string;

  @Column({
    type: 'jsonb',
    default: () => "'[]'::jsonb",
    comment: '命中的路由标签',
  })
  routeLabels!: string[];

  @Column({
    type: 'jsonb',
    default: () => "'[]'::jsonb",
    comment: '路由命中原因',
  })
  routeReasons!: string[];

  @Column({ type: 'boolean', default: false, comment: '是否命中缓存' })
  cacheHit!: boolean;

  @Column({ type: 'int', default: 0, comment: '检索耗时（毫秒）' })
  retrievalLatencyMs!: number;

  @Column({ type: 'boolean', default: false, comment: '是否命中结构化画像' })
  profileHit!: boolean;

  @Column({ type: 'boolean', default: false, comment: '是否命中会话摘要' })
  summaryHit!: boolean;

  @Column({ type: 'int', default: 0, comment: '长期记忆文本命中数' })
  memoryTextHits!: number;

  @Column({ type: 'int', default: 0, comment: '长期记忆向量补充命中数' })
  memoryVectorHits!: number;

  @Column({ type: 'int', default: 0, comment: '媒体记忆文本命中数' })
  mediaTextHits!: number;

  @Column({ type: 'int', default: 0, comment: '媒体记忆向量补充命中数' })
  mediaVectorHits!: number;

  @Column({ type: 'int', default: 0, comment: '最近消息条数' })
  recentMessagesCount!: number;

  @Column({
    type: 'jsonb',
    default: () => "'[]'::jsonb",
    comment: '命中的长期记忆 ID 列表',
  })
  memoryItemIds!: string[];

  @Column({
    type: 'jsonb',
    default: () => "'[]'::jsonb",
    comment: '命中的媒体记忆 ID 列表',
  })
  mediaItemIds!: string[];

  @Column({ type: 'boolean', default: false, comment: '是否建议知识库 RAG' })
  knowledgeRagSuggested!: boolean;

  @Column({ type: 'int', default: 0, comment: '拼接上下文字符数' })
  contextCharacters!: number;

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt!: Date;
}
