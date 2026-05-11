import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';

/**
 * JWT Payload 类型
 * sign 时写入什么字段，这里就定义什么字段
 */
export interface JwtPayload {
  /** 用户 ID（JWT 规范用 sub 表示主体） */
  sub: string;
  phone: string;
}

/**
 * JWT 策略
 *
 * Passport 的策略模式：每种认证方式（JWT、OAuth、Local）都是一个 Strategy。
 * PassportStrategy(Strategy, 'jwt') 注册为名为 'jwt' 的策略。
 *
 * 工作流程：
 * 1. 请求进来 → AuthGuard('jwt') 触发
 * 2. 从 Authorization: Bearer <token> 提取 token
 * 3. 用 JWT_SECRET 验证签名和过期时间
 * 4. 验证通过 → 调用 validate() → 返回值挂到 request.user 上
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(configService: ConfigService) {
    const secret = configService.get<string>('JWT_SECRET');
    const nodeEnv = configService.get<string>('NODE_ENV');

    if (!secret && nodeEnv === 'production') {
      throw new Error('生产环境必须设置 JWT_SECRET 环境变量');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret ?? 'dreamscope-dev-secret',
    });
  }

  /**
   * 验证通过后调用，返回值会被挂到 request.user 上
   * 这里只返回必要信息，不返回密码等敏感字段
   */
  validate(payload: JwtPayload): { userId: string; phone: string } {
    return { userId: payload.sub, phone: payload.phone };
  }
}
