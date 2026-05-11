import { Injectable, Inject, Logger } from '@nestjs/common';
import type { AiProviderInterface } from '../providers/ai-provider.interface';

/**
 * Embedding 服务
 *
 * 对 AI Provider 的封装，提供更高级的功能：
 * - 批量生成（自动分批、并发控制）
 * - 缓存（可选，后续可加 Redis 缓存）
 * - 监控（日志、指标）
 *
 * 为什么需要这层封装？
 * - EmbeddingService 是业务层接口，屏蔽底层 Provider 实现
 * - 方便后续添加缓存、监控等横切关注点
 * - KnowledgeModule 只依赖 EmbeddingService，不直接依赖具体 Provider
 */
@Injectable()
export class EmbeddingService {
  private readonly logger = new Logger(EmbeddingService.name);

  constructor(
    @Inject('EMBEDDING_PROVIDER')
    private readonly provider: AiProviderInterface,
  ) {}

  /**
   * 生成单个文本的 Embedding 向量
   */
  async embedOne(text: string): Promise<number[]> {
    this.logger.debug(`生成 Embedding: ${text.substring(0, 50)}...`);
    return this.provider.embedOne(text);
  }

  /**
   * 批量生成 Embedding 向量
   *
   * @param texts - 待向量化的文本数组
   * @returns 向量数组，与输入文本一一对应
   */
  async embed(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }

    this.logger.log(`批量生成 Embedding: ${texts.length} 个文本`);
    const startTime = Date.now();

    const embeddings = await this.provider.embed(texts);

    const duration = Date.now() - startTime;
    this.logger.log(
      `Embedding 生成完成: ${texts.length} 个文本, 耗时 ${duration}ms`,
    );

    return embeddings;
  }

  /**
   * 计算两个向量的余弦相似度
   *
   * 余弦相似度衡量两个向量的方向相似程度，范围 [-1, 1]。
   * 值越接近 1，表示语义越相似。
   *
   * 为什么用余弦而非欧氏距离？
   * - 高维空间中，欧氏距离受维度灾难影响，所有点距离趋于相等
   * - 余弦相似度只看方向，不看长度，对文本 Embedding 更合适
   * - 文本长度差异不应影响语义相似度判断
   */
  cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('向量维度不一致');
    }

    let dotProduct = 0;
    let normA = 0;
    let normB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    if (normA === 0 || normB === 0) {
      return 0;
    }

    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  }
}
