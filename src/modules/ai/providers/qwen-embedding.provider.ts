import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import {
  AiProviderInterface,
  EmbeddingConfig,
  DEFAULT_EMBEDDING_CONFIG,
} from '../providers/ai-provider.interface';

/**
 * 通义千问 Embedding Provider
 *
 * 使用阿里云 DashScope OpenAI 兼容接口。
 *
 * 为什么用 OpenAI 兼容接口而非 DashScope SDK？
 * - OpenAI SDK 更成熟稳定，TypeScript 类型完善
 * - 兼容接口让我们可以无缝切换到 OpenAI 或其他兼容服务
 * - DashScope SDK 的 Node.js 版本文档较少
 *
 * API 限制：
 * - 批次大小：10 个文本/次
 * - 单批次最大 Token：8192
 * - 并发限制：需要控制并发请求数，避免触发限流
 */
@Injectable()
export class QwenEmbeddingProvider implements AiProviderInterface {
  private readonly logger = new Logger(QwenEmbeddingProvider.name);
  private readonly client: OpenAI;
  private readonly config: EmbeddingConfig;

  constructor(private readonly configService: ConfigService) {
    // 从环境变量读取 DashScope API Key
    const apiKey = this.configService.get<string>('DASHSCOPE_API_KEY');
    if (!apiKey) {
      throw new Error('DASHSCOPE_API_KEY 环境变量未设置');
    }

    // 初始化 OpenAI 客户端，指向 DashScope 兼容接口
    this.client = new OpenAI({
      apiKey,
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    });

    // 合并默认配置和环境变量配置
    this.config = {
      ...DEFAULT_EMBEDDING_CONFIG,
      model: this.configService.get<string>(
        'EMBEDDING_MODEL',
        DEFAULT_EMBEDDING_CONFIG.model,
      ),
      dimension: this.configService.get<number>(
        'EMBEDDING_DIMENSION',
        DEFAULT_EMBEDDING_CONFIG.dimension,
      ),
      batchSize: this.configService.get<number>(
        'EMBEDDING_BATCH_SIZE',
        DEFAULT_EMBEDDING_CONFIG.batchSize,
      ),
      concurrency: this.configService.get<number>(
        'EMBEDDING_CONCURRENCY',
        DEFAULT_EMBEDDING_CONFIG.concurrency,
      ),
    };

    this.logger.log(
      `QwenEmbeddingProvider 初始化: model=${this.config.model}, dimension=${this.config.dimension}`,
    );
  }

  /**
   * 生成单个文本的 Embedding 向量
   */
  async embedOne(text: string): Promise<number[]> {
    const results = await this.embed([text]);
    return results[0];
  }

  /**
   * 批量生成 Embedding 向量
   *
   * 实现策略：
   * 1. 分批：每批最多 batchSize 个文本（text-embedding-v4 限制 10 个）
   * 2. 并发控制：最多 concurrency 个并发请求（避免限流）
   * 3. 失败重试：单批失败时重试 3 次
   */
  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    // 分批处理
    const batches: string[][] = [];
    for (let i = 0; i < texts.length; i += this.config.batchSize) {
      batches.push(texts.slice(i, i + this.config.batchSize));
    }

    this.logger.debug(
      `批量 Embedding: ${texts.length} 个文本, 分 ${batches.length} 批`,
    );

    // 并发控制执行
    const results: number[][][] = [];
    for (let i = 0; i < batches.length; i += this.config.concurrency) {
      const concurrentBatches = batches.slice(i, i + this.config.concurrency);
      const batchResults = await Promise.all(
        concurrentBatches.map((batch) => this.embedBatch(batch)),
      );
      results.push(...batchResults);
    }

    // 合并结果
    return results.flat();
  }

  /**
   * 单批 Embedding 生成
   *
   * 失败时重试 3 次，每次间隔 1 秒
   */
  private async embedBatch(texts: string[]): Promise<number[][]> {
    let lastError: Error | null = null;

    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const response = await this.client.embeddings.create({
          model: this.config.model,
          input: texts,
          dimensions: this.config.dimension,
        });

        // 按 index 排序，确保顺序正确
        const sorted = response.data.sort((a, b) => a.index - b.index);
        return sorted.map((item) => item.embedding);
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `Embedding 批次失败 (尝试 ${attempt}/3): ${lastError.message}`,
        );
        if (attempt < 3) {
          await this.sleep(1000);
        }
      }
    }

    throw lastError || new Error('Embedding 生成失败');
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}
