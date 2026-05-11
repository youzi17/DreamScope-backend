import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { DocumentChunk } from '../../entities/document-chunk.entity';
import {
  RetrievalResult,
  RetrievalOptions,
  DEFAULT_RETRIEVAL_OPTIONS,
} from './retrieval.interface';

/**
 * BM25 检索器
 *
 * 使用 PostgreSQL 全文检索（tsvector + tsquery）实现 BM25 检索。
 *
 * BM25 vs TF-IDF：
 * - BM25 加了词频饱和（词出现 100 次不比 10 次好太多）
 * - BM25 加了文档长度归一化，更适合长文档
 *
 * 为什么用 tsvector 而非专用搜索引擎？
 * - 本项目文档量预估 10 万级，PostgreSQL 完全胜任
 * - 同库查询避免跨库 JOIN
 * - GIN 索引性能足够
 *
 * PostgreSQL 全文检索函数：
 * - to_tsvector('simple', content): 将文本转换为 tsvector
 * - plainto_tsquery('simple', query): 将查询转换为 tsquery
 * - ts_rank_cd(tsvector, tsquery): 计算 BM25 分数
 */
@Injectable()
export class BM25Retriever {
  private readonly logger = new Logger(BM25Retriever.name);

  constructor(
    @InjectRepository(DocumentChunk)
    private readonly chunkRepository: Repository<DocumentChunk>,
  ) {}

  /**
   * BM25 检索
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

    this.logger.debug(`BM25 检索: query="${query}", topK=${topK}`);

    // 构建查询
    const qb = this.chunkRepository
      .createQueryBuilder('chunk')
      .leftJoinAndSelect('chunk.document', 'document')
      .leftJoinAndSelect('document.knowledgeBase', 'kb')
      .where('document.deletedAt IS NULL') // 排除软删除的文档
      .andWhere('chunk.tsvector IS NOT NULL'); // 确保有 tsvector

    // 按心理学派筛选
    if (school) {
      qb.andWhere('kb.school = :school', { school });
    }

    // 使用 PostgreSQL 全文检索
    // ts_rank_cd 计算覆盖密度排名分数（近似 BM25 效果）
    const results = await qb
      .addSelect(
        `ts_rank_cd(chunk.tsvector, plainto_tsquery('simple', :query))`,
        'score',
      )
      .setParameters({ query })
      .having(
        `ts_rank_cd(chunk.tsvector, plainto_tsquery('simple', :query)) > 0`,
      )
      .groupBy('chunk.id, document.id, kb.id')
      .orderBy('score', 'DESC')
      .limit(topK)
      .getRawAndEntities();

    // 转换为统一格式
    return results.entities.map((chunk, index) => ({
      chunkId: chunk.id,
      documentId: chunk.documentId,
      content: chunk.content,
      score: parseFloat(results.raw[index]?.score ?? '0'),
      source: chunk.document?.title,
    }));
  }
}
