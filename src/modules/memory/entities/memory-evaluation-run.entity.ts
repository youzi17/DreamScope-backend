import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('memory_evaluation_runs')
@Index('idx_memory_evaluation_runs_user_created', ['userId', 'createdAt'])
@Index('idx_memory_evaluation_runs_dataset_id', ['datasetId'])
export class MemoryEvaluationRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '用户 ID' })
  userId!: string;

  @Column({ type: 'uuid', nullable: true, comment: '评测数据集 ID' })
  datasetId!: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true, comment: '运行名称' })
  name!: string | null;

  @Column({ type: 'varchar', length: 50, default: 'completed', comment: '运行状态' })
  status!: string;

  @Column({ type: 'int', default: 0, comment: '评测样本数' })
  itemCount!: number;

  @Column({ type: 'decimal', precision: 6, scale: 4, default: 0, comment: '平均 Context Precision@K' })
  avgContextPrecision!: string;

  @Column({ type: 'decimal', precision: 6, scale: 4, default: 0, comment: '平均 Context Recall' })
  avgContextRecall!: string;

  @Column({ type: 'decimal', precision: 6, scale: 4, default: 0, comment: '平均 Faithfulness' })
  avgFaithfulness!: string;

  @Column({ type: 'decimal', precision: 6, scale: 4, default: 0, comment: '平均 Answer Relevancy' })
  avgAnswerRelevancy!: string;

  @Column({
    type: 'jsonb',
    default: () => "'{}'::jsonb",
    comment: '运行摘要',
  })
  summaryJson!: Record<string, unknown>;

  @Column({
    type: 'jsonb',
    default: () => "'{}'::jsonb",
    comment: '逐项评测结果',
  })
  resultJson!: Record<string, unknown>;

  @Column({
    type: 'jsonb',
    default: () => "'{}'::jsonb",
    comment: '运行配置',
  })
  configJson!: Record<string, unknown>;

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt!: Date;
}
