import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { QwenEmbeddingProvider } from './providers/qwen-embedding.provider';
import { QwenChatProvider } from './providers/qwen-chat.provider';
import { DeepSeekChatProvider } from './providers/deepseek-chat.provider';
import { EmbeddingService } from './services/embedding.service';
import { AiService } from './ai.service';
import { TokenCounterService } from './services/token-counter.service';
import type { ChatProviderInterface } from './providers/ai-provider.interface';

/**
 * AI 模块
 *
 * 提供统一的 AI 能力接口，屏蔽具体模型差异。
 *
 * 设计决策：
 * - @Global() 全局导出，其他模块无需显式 import
 * - Embedding 和 Chat 分离为两个独立的注入 token
 * - Chat Provider 通过 CHAT_PROVIDERS token 注入降级链数组
 * - 降级顺序由 CHAT_PROVIDERS 工厂函数决定：qwen-max → deepseek-chat
 *
 * 导出：
 * - EmbeddingService：文本向量化（M2 知识库引擎使用）
 * - AiService：Chat 能力（M4 梦境解析使用）
 * - TokenCounterService：Token 用量统计
 */
@Global()
@Module({
  providers: [
    // ==================== Embedding ====================
    QwenEmbeddingProvider,
    {
      provide: 'EMBEDDING_PROVIDER',
      useExisting: QwenEmbeddingProvider,
    },
    EmbeddingService,

    // ==================== Chat Providers ====================
    QwenChatProvider,
    DeepSeekChatProvider,

    /**
     * Chat Provider 降级链
     *
     * 为什么用工厂函数而非直接数组？
     * - 可以根据环境变量动态决定降级顺序
     * - 未配置 API Key 的 Provider 可以跳过
     * - 方便后续添加更多 Provider
     */
    {
      provide: 'CHAT_PROVIDERS',
      useFactory: (
        configService: ConfigService,
        qwen: QwenChatProvider,
        deepseek: DeepSeekChatProvider,
      ): ChatProviderInterface[] => {
        const providers: ChatProviderInterface[] = [];

        // 主模型：通义千问（必须配置）
        if (configService.get<string>('DASHSCOPE_API_KEY')) {
          providers.push(qwen);
        }

        // 备用模型：DeepSeek（可选）
        if (configService.get<string>('DEEPSEEK_API_KEY')) {
          providers.push(deepseek);
        }

        if (providers.length === 0) {
          // 至少需要一个可用的 Chat Provider
          // 开发环境下允许启动但会在调用时报错
          providers.push(qwen);
        }

        return providers;
      },
      inject: [ConfigService, QwenChatProvider, DeepSeekChatProvider],
    },

    // ==================== Services ====================
    AiService,
    TokenCounterService,
  ],
  exports: [EmbeddingService, AiService, TokenCounterService],
})
export class AiModule {}
