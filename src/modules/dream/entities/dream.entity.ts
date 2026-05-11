import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  DeleteDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { Conversation } from '../../conversation/entities/conversation.entity';

/**
 * 梦境实体
 *
 * 设计决策：
 * - 使用软删除，防止用户误删后完全不可恢复
 * - 情绪标签直接存 PostgreSQL text[]，查询和展示都比额外拆表更直接
 * - 对话关系开启 soft-remove 级联，保证删除梦境时上下游数据一致
 */
@Entity('dreams')
export class Dream {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '所属用户 ID' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ length: 200, comment: '梦境标题' })
  title!: string;

  @Column({ type: 'text', comment: '梦境正文' })
  content!: string;

  @Column('text', {
    array: true,
    default: () => 'ARRAY[]::text[]',
    comment: '情绪标签数组',
  })
  emotionTags!: string[];

  @Column({ type: 'date', nullable: true, comment: '梦境发生日期' })
  dreamDate!: string | null;

  @Column({
    length: 20,
    default: 'private',
    comment: '可见性：private / public',
  })
  visibility!: 'private' | 'public';

  /**
   * Agent 解析提取的象征列表
   *
   * 为什么冗余存储而非从 messages JSONB 中提取？
   * - JSONB 嵌套查询脆弱，tool 返回格式变化会导致 SQL 报错
   * - 独立数组字段 unnest + GROUP BY 简单可靠，统计聚合性能好
   * - Agent 首次解析完成后由 AgentService 回写
   */
  @Column('text', {
    array: true,
    default: () => 'ARRAY[]::text[]',
    comment: 'Agent 提取的象征列表',
  })
  symbols!: string[];

  @DeleteDateColumn({
    type: 'timestamptz',
    nullable: true,
    comment: '软删除时间',
  })
  deletedAt!: Date | null;

  @CreateDateColumn({ comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ comment: '更新时间' })
  updatedAt!: Date;

  @OneToMany(() => Conversation, (conversation) => conversation.dream, {
    cascade: ['soft-remove'],
  })
  conversations!: Conversation[];
}
