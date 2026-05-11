import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Exclude } from 'class-transformer';

/**
 * 用户实体
 *
 * 登录标识用手机号（phone），而非 username/email。
 * 原因：国内场景手机号天然唯一，注册摩擦最小，后续可扩展短信验证码。
 */
@Entity('users')
export class User {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true, length: 20, comment: '手机号，登录标识' })
  phone!: string;

  /** bcrypt 哈希值，序列化时自动排除，防止接口泄露 */
  @Exclude()
  @Column({ length: 72, comment: '密码哈希值（bcrypt, rounds=10）' })
  passwordHash!: string;

  @Column({ type: 'varchar', length: 50, nullable: true, comment: '昵称' })
  nickname!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, comment: '头像 URL' })
  avatar!: string | null;

  @CreateDateColumn({ comment: '注册时间' })
  createdAt!: Date;

  @UpdateDateColumn({ comment: '最后更新时间' })
  updatedAt!: Date;
}
