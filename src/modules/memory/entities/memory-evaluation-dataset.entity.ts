import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('memory_evaluation_datasets')
@Index('idx_memory_evaluation_datasets_user_created', ['userId', 'createdAt'])
export class MemoryEvaluationDataset {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '用户 ID' })
  userId!: string;

  @Column({ type: 'varchar', length: 200, comment: '评测数据集名称' })
  name!: string;

  @Column({ type: 'text', nullable: true, comment: '评测数据集描述' })
  description!: string | null;

  @Column({
    type: 'jsonb',
    default: () => "'[]'::jsonb",
    comment: '评测数据项',
  })
  itemsJson!: Array<Record<string, unknown>>;

  @Column({ type: 'timestamptz', nullable: true, comment: '最近运行时间' })
  latestRunAt!: Date | null;

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt!: Date;
}
