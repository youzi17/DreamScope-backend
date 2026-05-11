import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  Index,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';

/**
 * Refresh Token 实体
 *
 * 为什么存数据库而不是只靠 JWT 签名验证？
 * 存数据库可以主动吊销（登出、修改密码、发现异常时），
 * 纯 JWT 方案在 token 过期前无法作废。
 *
 * 轮换策略：每次刷新时旧 token 作废，生成新 token，
 * 防止 refresh_token 被盗后长期有效。
 */
@Entity('refresh_tokens')
export class RefreshToken {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  /** 存储 token 哈希值而非明文，防止数据库泄露后 token 被直接使用 */
  @Index()
  @Column({ length: 72, comment: 'refresh_token 的 bcrypt 哈希值' })
  tokenHash!: string;

  @Column({ type: 'uuid', comment: '所属用户 ID' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'timestamptz', comment: '过期时间' })
  expiresAt!: Date;

  @Column({ default: false, comment: '是否已吊销' })
  revoked!: boolean;

  @CreateDateColumn({ comment: '创建时间' })
  createdAt!: Date;
}
