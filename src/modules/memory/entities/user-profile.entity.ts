import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  JoinColumn,
  OneToOne,
  Index,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';

@Entity('user_profiles')
@Index('uq_user_profiles_user_id', ['userId'], { unique: true })
@Index('idx_user_profiles_preferred_style', ['preferredStyle'])
export class UserProfile {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '用户 ID' })
  userId!: string;

  @OneToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'date', nullable: true, comment: '出生日期，用于运行时计算年龄' })
  birthday!: string | null;

  @Column({ type: 'varchar', length: 20, nullable: true, comment: '性别' })
  gender!: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
    comment: '对话展示名，可与用户昵称解耦',
  })
  displayName!: string | null;

  @Column({
    type: 'varchar',
    length: 50,
    nullable: true,
    comment: '偏好解析风格，如 freudian / lacanian / zhougong',
  })
  preferredStyle!: string | null;

  @Column({
    type: 'jsonb',
    default: () => "'{}'::jsonb",
    comment: '结构化偏好与画像补充字段',
  })
  preferencesJson!: Record<string, unknown>;

  @Column({ type: 'int', default: 1, comment: '画像版本，用于缓存失效' })
  profileVersion!: number;

  @CreateDateColumn({ type: 'timestamptz', comment: '创建时间' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz', comment: '更新时间' })
  updatedAt!: Date;
}
