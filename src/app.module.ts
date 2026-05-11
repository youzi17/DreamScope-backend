import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ScheduleModule } from '@nestjs/schedule';
import { getDatabaseConfig } from './config/database.config';
import { AiModule } from './modules/ai/ai.module';
import { UserModule } from './modules/user/user.module';
import { AuthModule } from './modules/auth/auth.module';
import { KnowledgeModule } from './modules/knowledge/knowledge.module';
import { DreamModule } from './modules/dream/dream.module';
import { ConversationModule } from './modules/conversation/conversation.module';
import { AgentModule } from './modules/agent/agent.module';
import { SearchModule } from './modules/search/search.module';
import { MemoryModule } from './modules/memory/memory.module';

/**
 * 根模块
 *
 * NestJS 的模块系统是树形结构，AppModule 是根节点。
 * 所有功能模块都在这里注册，NestJS 的 IoC 容器会自动解析依赖关系。
 *
 * 模块加载顺序：
 * 1. ConfigModule（全局配置，最先加载）
 * 2. TypeOrmModule（数据库连接）
 * 3. AiModule（全局 AI 服务，Embedding 等）
 * 4. 业务模块（UserModule、AuthModule、KnowledgeModule）
 */
@Module({
  imports: [
    // 全局配置模块，加载 .env 文件
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),

    // 定时任务模块
    ScheduleModule.forRoot(),

    // 数据库连接
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: getDatabaseConfig,
    }),

    // AI 模块（全局，提供 EmbeddingService）
    AiModule,

    // 业务模块
    UserModule,
    AuthModule,
    KnowledgeModule,
    DreamModule,
    ConversationModule,
    AgentModule,
    SearchModule,
    MemoryModule,
  ],
})
export class AppModule {}
