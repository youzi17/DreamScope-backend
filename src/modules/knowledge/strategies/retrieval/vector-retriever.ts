import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { DocumentChunk } from '../../entities/document-chunk.entity';
import { EmbeddingService } from '../../../ai/services/embedding.service';
import {
  RetrievalResult,
  RetrievalOptions,
  DEFAULT_RETRIEVAL_OPTIONS,
} from './retrieval.interface';

/**
 * 向量检索器
 *
 * 使用 pgvector 扩展实现向量相似度检索。
 *
 * 为什么用余弦相似度而非欧氏距离？
 * - 高维空间中，欧氏距离受维度灾难影响，所有点距离趋于相等
 * - 余弦相似度只看方向，不看长度，对文本 Embedding 更合适
 * - 文本长度差异不应影响语义相似度判断
 *
 * pgvector 余弦相似度：
 * - <=> 操作符：计算余弦距离（1 - 余弦相似度）
 * - 返回值越小，相似度越高
 * - 我们用 1 - <=> 得到相似度分数
 */
@Injectable()
export class VectorRetriever {
  private readonly logger = new Logger(VectorRetriever.name);

  constructor(
    @InjectRepository(DocumentChunk)
    private readonly chunkRepository: Repository<DocumentChunk>,
    private readonly embeddingService: EmbeddingService,
  ) {}

  /**
   * 向量检索
   *
   * @param query - 查询文本
   * @param options - 检索选项
   * @returns 检索结果数组
   */
  async search(
    query: string,
    options: RetrievalOptions = DEFAULT_RETRIEVAL_OPTIONS,
  ): Promise<RetrievalResult[]> {
    const { topK, school } = options;

    this.logger.debug(`向量检索: query="${query}", topK=${topK}`);

    // 1. 生成查询向量
    const queryEmbedding = await this.embeddingService.embedOne(query);

    // 2. 构建查询
    // 使用 pgvector 的余弦距离操作符 <=>
    // 转换为字符串格式：'[1,2,3]'
    const queryVector = `[${queryEmbedding.join(',')}]`;

    let qb = this.chunkRepository
      .createQueryBuilder('chunk')
      .leftJoinAndSelect('chunk.document', 'document')
      .leftJoinAndSelect('document.knowledgeBase', 'kb')
      .where('document.deletedAt IS NULL') // 排除软删除的文档
      .andWhere('chunk.embedding IS NOT NULL'); // 确保有向量

    // 按心理学派筛选
    if (school) {
      qb = qb.andWhere('kb.school = :school', { school });
    }

    // 3. 计算余弦相似度并排序
    // <=> 返回余弦距离（0-2），相似度 = 1 - 距离
    const results = await qb
      .addSelect(`1 - (chunk.embedding <=> :vector::vector)`, 'score')
      .setParameters({ vector: queryVector })
      .orderBy('score', 'DESC')
      .limit(topK)
      .getRawAndEntities();

    // 转换为统一格式
    return results.entities.map((chunk, index) => ({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      content: chunk.content,
      score: parseFloat(results.raw[index]?.score || '0'),
      source: chunk.document?.title,
    }));
  }
}
