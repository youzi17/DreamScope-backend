import { ConfigService } from '@nestjs/config';
import { JwtModuleOptions } from '@nestjs/jwt';
import type { StringValue } from 'ms';

/**
 * JWT 配置工厂函数
 * 生产环境必须设置 JWT_SECRET，否则直接抛错
 */
export const getJwtConfig = (
  configService: ConfigService,
): JwtModuleOptions => {
  const secret = configService.get<string>('JWT_SECRET');
  const nodeEnv = configService.get<string>('NODE_ENV');

  if (!secret && nodeEnv === 'production') {
    throw new Error('生产环境必须设置 JWT_SECRET 环境变量');
  }

  return {
    secret: secret ?? 'dreamscope-dev-secret',
    signOptions: {
      expiresIn: configService.get<string>(
        'JWT_EXPIRES_IN',
        '15m',
      ) as StringValue,
    },
  };
};
