import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';

/**
 * 数据库配置工厂函数
 * 使用 ConfigService 从环境变量读取配置，避免硬编码
 */
export const getDatabaseConfig = (
  configService: ConfigService,
): TypeOrmModuleOptions => ({
  type: 'postgres',
  host: configService.get<string>('DB_HOST', 'localhost'),
  port: configService.get<number>('DB_PORT', 5432),
  username: configService.get<string>('DB_USERNAME', 'postgres'),
  password: configService.get<string>('DB_PASSWORD', 'postgres'),
  database: configService.get<string>('DB_DATABASE', 'dreamscope'),
  // 自动同步实体到数据库（默认关闭，需显式设置 DB_SYNCHRONIZE=true 开启）
  synchronize: configService.get<string>('DB_SYNCHRONIZE') === 'true',
  // 统一使用 pgcrypto 的 gen_random_uuid()，避免 uuid-ossp / pgcrypto 混用
  uuidExtension: 'pgcrypto',
  // 自动加载所有实体，不需要手动注册
  autoLoadEntities: true,
  logging: configService.get<string>('NODE_ENV') === 'development',
});
