import { Logger } from '@nestjs/common';
import { RetrievalResult } from './retrieval.interface';

/**
 * RRF（Reciprocal Rank Fusion）融合器
 *
 * 将多路检索结果融合为一个排序结果。
 *
 * RRF 公式：
 * score(d) = Σ 1/(k + rank_i(d))
 *
 * 其中：
 * - d: 文档
 * - rank_i(d): 文档 d 在第 i 路结果中的排名（从 1 开始）
 * - k: 平滑参数，默认 60（经验值）
 *
 * 为什么用 RRF？
 * - 简单高效，不需要训练
 * - 对各路结果的分数尺度不敏感
 * - k=60 是经验值，防止排名靠前的结果权重过大
 *
 * 为什么不直接用分数加权？
 * - BM25 分数和向量相似度分数尺度不同，难以直接比较
 * - RRF 只用排名，避免了分数尺度问题
 */
export class RRFFusion {
  private readonly logger = new Logger(RRFFusion.name);
  private readonly k: number;

  constructor(k = 60) {
    this.k = k;
    this.logger.log(`RRF 融合器初始化: k=${k}`);
  }

  /**
   * 融合多路检索结果
   *
   * @param resultSets - 多路检索结果数组
   * @returns 融合后的结果
   */
  merge(...resultSets: RetrievalResult[][]): RetrievalResult[] {
    // 1. 收集所有唯一的 chunkId
    const chunkIds = new Set<string>();
    for (const results of resultSets) {
      for (const result of results) {
        chunkIds.add(result.chunkId);
      }
    }

    // 2. 计算每个 chunk 的 RRF 分数
    const scores = new Map<
      string,
      { result: RetrievalResult; score: number }
    >();

    for (const chunkId of chunkIds) {
      let rrfScore = 0;
      let bestResult: RetrievalResult | null = null;

      for (const results of resultSets) {
        // 找到该 chunk 在当前结果集中的排名
        const rank = results.findIndex((r) => r.chunkId === chunkId) + 1;
        if (rank > 0) {
          rrfScore += 1 / (this.k + rank);
          // 保存第一次出现的结果（包含 content 等信息）
          if (!bestResult) {
            bestResult = results[rank - 1];
          }
        }
      }

      if (bestResult) {
        scores.set(chunkId, {
          result: bestResult,
          score: rrfScore,
        });
      }
    }

    // 3. 按 RRF 分数排序
    const merged = Array.from(scores.values())
      .map(({ result, score }) => ({
        ...result,
        score, // 用 RRF 分数替换原始分数
      }))
      .sort((a, b) => b.score - a.score);

    this.logger.debug(
      `RRF 融合完成: 输入=${resultSets.map((r) => r.length).join('+')}, 输出=${merged.length}`,
    );

    return merged;
  }
}
