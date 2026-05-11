import {
  Injectable,
  ConflictException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcryptjs';
import { User } from './entities/user.entity';

/**
 * 用户服务
 *
 * 用户实体的唯一写入方。其他模块只能通过此 Service 读写用户数据，
 * 禁止直接注入 UserRepository。
 */
@Injectable()
export class UserService {
  private readonly logger = new Logger(UserService.name);

  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}

  /**
   * 创建用户
   * bcrypt salt rounds = 10：安全性与性能的平衡点，生产环境可调至 12
   */
  async create(phone: string, password: string): Promise<User> {
    const existing = await this.userRepository.findOne({ where: { phone } });
    if (existing) {
      throw new ConflictException('手机号已注册');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = this.userRepository.create({ phone, passwordHash });

    this.logger.log(`新用户注册: ${phone}`);
    return this.userRepository.save(user);
  }

  /** 根据手机号查找（登录用） */
  async findByPhone(phone: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { phone } });
  }

  /** 根据 ID 查找 */
  async findById(id: string): Promise<User | null> {
    return this.userRepository.findOne({ where: { id } });
  }

  /** 更新昵称/头像 */
  async updateProfile(
    id: string,
    data: { nickname?: string; avatar?: string },
  ): Promise<User> {
    const user = await this.findById(id);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    Object.assign(user, data);
    return this.userRepository.save(user);
  }

  /** 验证密码 */
  async validatePassword(user: User, password: string): Promise<boolean> {
    return bcrypt.compare(password, user.passwordHash);
  }
}
