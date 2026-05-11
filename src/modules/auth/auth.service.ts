import { Injectable, UnauthorizedException, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';
import type { StringValue } from 'ms';
import { UserService } from '../user/user.service';
import { RefreshToken } from './entities/refresh-token.entity';
import { RegisterDto, LoginDto } from './dto/auth.dto';
import { JwtPayload } from './strategies/jwt.strategy';

/**
 * 对外响应结构（响应体）
 * refresh_token 不放响应体，由 Controller 通过 Set-Cookie 写入 HttpOnly Cookie
 */
export interface AuthResult {
  accessToken: string;
  user: {
    id: string;
    phone: string;
    nickname: string | null;
    avatar: string | null;
  };
}

/**
 * Service 内部结果（含 rawRefreshToken）
 * Controller 拿到后通过 Response.cookie() 写入，不暴露给前端 JS
 */
export interface AuthInternalResult extends AuthResult {
  rawRefreshToken: string;
}

/**
 * 认证服务
 *
 * 职责：注册、登录、Token 签发与刷新。
 * 不直接持有 UserRepository，通过 UserService 访问用户数据（单一职责）。
 *
 * 双 Token 设计：
 * - access_token：短期（15min），无状态 JWT，Authorization 头携带
 * - refresh_token：长期（7d），存数据库哈希值，通过 HttpOnly Cookie 传输，可主动吊销
 *
 * 为什么 refresh_token 用 HttpOnly Cookie 而非 localStorage？
 * HttpOnly Cookie 无法被 JS 读取，XSS 攻击无法窃取 token。
 * localStorage 可被任意 JS 读取，一旦 XSS 就全丢了。
 */
@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    @InjectRepository(RefreshToken)
    private readonly refreshTokenRepository: Repository<RefreshToken>,
  ) {}

  /** 注册 */
  async register(dto: RegisterDto): Promise<AuthInternalResult> {
    const user = await this.userService.create(dto.phone, dto.password);
    this.logger.log(`用户注册成功: ${user.phone}`);
    return this.buildAuthResult(
      user.id,
      user.phone,
      user.nickname,
      user.avatar,
    );
  }

  /** 登录 */
  async login(dto: LoginDto): Promise<AuthInternalResult> {
    const user = await this.userService.findByPhone(dto.phone);
    if (
      !user ||
      !(await this.userService.validatePassword(user, dto.password))
    ) {
      throw new UnauthorizedException('手机号或密码错误');
    }
    this.logger.log(`用户登录成功: ${user.phone}`);
    return this.buildAuthResult(
      user.id,
      user.phone,
      user.nickname,
      user.avatar,
    );
  }

  /**
   * 刷新 Token（refresh_token 从 HttpOnly Cookie 读取，由 Controller 传入）
   *
   * 轮换策略：旧 refresh_token 立即吊销，生成新的 access_token + refresh_token。
   *
   * 性能优化：token 格式为 `{userId}:{randomHex}`，
   * 先按 userId 过滤缩小范围，再 bcrypt 比对，避免全表扫描。
   */
  async refresh(rawRefreshToken: string): Promise<AuthInternalResult> {
    const separatorIndex = rawRefreshToken.indexOf(':');
    if (separatorIndex === -1) {
      throw new UnauthorizedException('refresh_token 格式无效');
    }
    const userId = rawRefreshToken.substring(0, separatorIndex);

    // 只查当前用户的未吊销 token，避免全表扫描
    const userTokens = await this.refreshTokenRepository.find({
      where: { userId, revoked: false },
      relations: ['user'],
    });

    let matched: RefreshToken | null = null;
    for (const token of userTokens) {
      //过期时间
      if (token.expiresAt < new Date()) continue;
      const isMatch = await bcrypt.compare(rawRefreshToken, token.tokenHash);
      if (isMatch) {
        matched = token;
        break;
      }
    }

    if (!matched) {
      throw new UnauthorizedException('refresh_token 无效或已过期');
    }

    matched.revoked = true;
    await this.refreshTokenRepository.save(matched);
    this.logger.log(`Token 刷新成功: userId=${userId}`);

    return this.buildAuthResult(
      matched.userId,
      matched.user.phone,
      matched.user.nickname,
      matched.user.avatar,
    );
  }

  /**
   * 签发 access_token + refresh_token
   *
   * refresh_token 格式：`{userId}:{randomHex}`
   * - userId 前缀用于刷新时快速定位数据库记录，避免全表扫描
   * - 存入数据库时只存 bcrypt 哈希值，防止数据库泄露后 token 被直接使用
   */
  private async issueTokenPair(
    userId: string,
    phone: string,
  ): Promise<{ accessToken: string; rawRefreshToken: string }> {
    const payload: JwtPayload = { sub: userId, phone };
    const accessToken = this.jwtService.sign(payload);

    const rawRefreshToken = `${userId}:${crypto.randomBytes(40).toString('hex')}`;
    const tokenHash = await bcrypt.hash(rawRefreshToken, 10);

    const refreshExpiresIn = this.configService.get<string>(
      'REFRESH_TOKEN_EXPIRES_IN',
      '7d',
    ) as StringValue;

    const refreshTokenEntity = this.refreshTokenRepository.create({
      tokenHash,
      userId,
      expiresAt: this.parseExpiry(refreshExpiresIn),
    });
    await this.refreshTokenRepository.save(refreshTokenEntity);

    return { accessToken, rawRefreshToken };
  }

  /** 构建完整的认证响应（含 rawRefreshToken 供 Controller 写 Cookie） */
  private async buildAuthResult(
    userId: string,
    phone: string,
    nickname: string | null,
    avatar: string | null,
  ): Promise<AuthInternalResult> {
    const { accessToken, rawRefreshToken } = await this.issueTokenPair(
      userId,
      phone,
    );
    return {
      accessToken,
      rawRefreshToken,
      user: { id: userId, phone, nickname, avatar },
    };
  }

  /**
   * 登出：吊销指定的 refresh_token
   * 与 refresh() 相同的查找逻辑：按 userId 前缀缩小范围，再 bcrypt 比对
   */
  async revokeByRawToken(rawRefreshToken: string): Promise<void> {
    const separatorIndex = rawRefreshToken.indexOf(':');
    if (separatorIndex === -1) return;

    const userId = rawRefreshToken.substring(0, separatorIndex);
    const userTokens = await this.refreshTokenRepository.find({
      where: { userId, revoked: false },
    });

    for (const token of userTokens) {
      if (token.expiresAt < new Date()) continue;
      const isMatch = await bcrypt.compare(rawRefreshToken, token.tokenHash);
      if (isMatch) {
        token.revoked = true;
        await this.refreshTokenRepository.save(token);
        this.logger.log(`Token 吊销成功（登出）: userId=${userId}`);
        return;
      }
    }
  }

  /** 解析过期时间字符串为 Date，支持 Nd / Nh / Nm */
  private parseExpiry(expiry: string): Date {
    const now = Date.now();
    const match = /^(\d+)([dhm])$/.exec(expiry);
    if (!match) return new Date(now + 7 * 24 * 60 * 60 * 1000);
    const value = parseInt(match[1], 10);
    const multipliers: Record<string, number> = {
      d: 24 * 60 * 60 * 1000,
      h: 60 * 60 * 1000,
      m: 60 * 1000,
    };
    return new Date(now + value * multipliers[match[2]]);
  }
}
