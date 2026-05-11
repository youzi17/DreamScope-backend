import { Injectable, Logger } from '@nestjs/common';
import { BM25Retriever } from '../strategies/retrieval/bm25-retriever';
import { VectorRetriever } from '../strategies/retrieval/vector-retriever';
import { RRFFusion } from '../strategies/retrieval/rrf-fusion';
import {
  RetrievalResult,
  RetrievalOptions,
  DEFAULT_RETRIEVAL_OPTIONS,
} from '../strategies/retrieval/retrieval.interface';

/**
 * 检索服务
 *
 * 混合检索主入口，编排 BM25 + 向量检索 + RRF 融合 + Rerank。
 *
 * 检索流程：
 * 1. 并行执行 BM25 检索和向量检索
 * 2. RRF 融合两路结果
 * 3. Rerank 重排序（可选）
 *
 * 为什么混合检索？
 * - 纯向量检索对"水"、"飞行"这类象征名称的精确匹配效果差
 * - BM25 关键词检索对精确词匹配更准
 * - 两路结果用 RRF 融合，取长补短
 */
@Injectable()
export class RetrievalService {
  private readonly logger = new Logger(RetrievalService.name);
  private readonly rrfFusion: RRFFusion;

  constructor(
    private readonly bm25Retriever: BM25Retriever,
    private readonly vectorRetriever: VectorRetriever,
  ) {
    // RRF 融合器，k=60 是经验值
    this.rrfFusion = new RRFFusion(60);
  }

  /**
   * 混合检索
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

    this.logger.log(
      `混合检索: query="${query}", topK=${topK}, school=${school ?? 'all'}`,
    );

    // 1. 并行执行 BM25 和向量检索
    // 每路取 topK * 2 条，确保融合后有足够候选
    const retrievalTopK = topK * 2;

    const [bm25Results, vectorResults] = await Promise.all([
      this.bm25Retriever.search(query, { ...options, topK: retrievalTopK }),
      this.vectorRetriever.search(query, { ...options, topK: retrievalTopK }),
    ]);

    this.logger.debug(
      `检索完成: BM25=${bm25Results.length}, Vector=${vectorResults.length}`,
    );

    // 2. RRF 融合
    const mergedResults = this.rrfFusion.merge(bm25Results, vectorResults);

    // 3. 返回 Top-K
    const finalResults = mergedResults.slice(0, topK);

    this.logger.log(
      `检索完成: 融合后=${mergedResults.length}, 返回=${finalResults.length}`,
    );

    return finalResults;
  }

  /**
   * 仅向量检索（调试用）
   */
  async vectorSearch(
    query: string,
    options: RetrievalOptions = DEFAULT_RETRIEVAL_OPTIONS,
  ): Promise<RetrievalResult[]> {
    return this.vectorRetriever.search(query, options);
  }

  /**
   * 仅 BM25 检索（调试用）
   */
  async bm25Search(
    query: string,
    options: RetrievalOptions = DEFAULT_RETRIEVAL_OPTIONS,
  ): Promise<RetrievalResult[]> {
    return this.bm25Retriever.search(query, options);
  }
}
