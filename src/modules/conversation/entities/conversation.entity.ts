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
import { Dream } from '../../dream/entities/dream.entity';
import { User } from '../../user/entities/user.entity';
import { Message } from './message.entity';

@Entity('conversations')
export class Conversation {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', comment: '所属梦境 ID' })
  dreamId!: string;

  @ManyToOne(() => Dream, (dream) => dream.conversations, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'dreamId' })
  dream!: Dream;

  @Column({ type: 'uuid', comment: '所属用户 ID' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ length: 200, comment: '对话标题' })
  title!: string;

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

  @OneToMany(() => Message, (message) => message.conversation, {
    cascade: ['soft-remove'],
  })
  messages!: Message[];
}
