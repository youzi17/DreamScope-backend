import {
  ChunkingStrategy,
  ChunkResult,
  ChunkingOptions,
  DEFAULT_CHUNKING_OPTIONS,
} from './chunking-strategy.interface';

/**
 * 递归分块策略
 *
 * 先按大分隔符（章节）切，再按小分隔符（段落、句子）切，自适应文档结构。
 *
 * 优点：
 * - 自适应文档结构，保留语义层次
 * - 适合复杂结构的文档
 *
 * 缺点：
 * - 实现复杂
 * - 需要调整分隔符优先级
 *
 * 适用场景：
 * - 书籍、论文、技术文档
 * - 有明确章节结构的文档
 *
 * 分隔符优先级（从大到小）：
 * 1. 章节：## 标题、===、---
 * 2. 段落：空行
 * 3. 句子：句号、问号、感叹号
 */
export class RecursiveStrategy implements ChunkingStrategy {
  readonly name = 'recursive';

  // 分隔符优先级（从大到小）
  private readonly separators = [
    /\n#{1,3}\s+.+\n/, // Markdown 标题
    /\n={3,}\n|\n-{3,}\n/, // 分隔线
    /\n\s*\n/, // 空行（段落）
    /(?<=[。！？.!?])\s*/, // 句子
  ];

  chunk(content: string, options?: ChunkingOptions): ChunkResult[] {
    const { chunkSize } = {
      ...DEFAULT_CHUNKING_OPTIONS,
      ...options,
    };

    return this.recursiveChunk(content, chunkSize, 0);
  }

  /**
   * 递归分块
   *
   * @param content - 待分块内容
   * @param chunkSize - 目标分块大小
   * @param separatorIndex - 当前使用的分隔符索引
   * @param baseIndex - 基础索引（用于计算全局索引）
   */
  private recursiveChunk(
    content: string,
    chunkSize: number,
    separatorIndex: number,
    baseIndex = 0,
  ): ChunkResult[] {
    // 如果内容已经足够小，直接返回
    if (content.length <= chunkSize) {
      return content.trim()
        ? [{ content: content.trim(), index: baseIndex }]
        : [];
    }

    // 如果已经尝试完所有分隔符，按字符切分
    if (separatorIndex >= this.separators.length) {
      return this.splitBySize(content, chunkSize, baseIndex);
    }

    const separator = this.separators[separatorIndex];
    const parts = content.split(separator).filter((p) => p.trim().length > 0);

    // 如果分隔后只有一部分，尝试下一个分隔符
    if (parts.length <= 1) {
      return this.recursiveChunk(
        content,
        chunkSize,
        separatorIndex + 1,
        baseIndex,
      );
    }

    const chunks: ChunkResult[] = [];
    let currentIndex = baseIndex;
    let currentChunk = '';

    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;

      // 如果当前块 + 新部分不超过限制，合并
      if (currentChunk.length + trimmed.length + 2 <= chunkSize) {
        currentChunk += (currentChunk ? '\n\n' : '') + trimmed;
      } else {
        // 保存当前块
        if (currentChunk) {
          chunks.push({ content: currentChunk, index: currentIndex });
          currentIndex++;
        }

        // 如果部分本身超长，递归处理
        if (trimmed.length > chunkSize) {
          const subChunks = this.recursiveChunk(
            trimmed,
            chunkSize,
            separatorIndex + 1,
            currentIndex,
          );
          chunks.push(...subChunks);
          currentIndex += subChunks.length;
          currentChunk = '';
        } else {
          currentChunk = trimmed;
        }
      }
    }

    // 保存最后一个块
    if (currentChunk) {
      chunks.push({ content: currentChunk, index: currentIndex });
    }

    return chunks;
  }

  /**
   * 按字符大小切分（最后的兜底方案）
   */
  private splitBySize(
    content: string,
    chunkSize: number,
    baseIndex: number,
  ): ChunkResult[] {
    const chunks: ChunkResult[] = [];
    let index = baseIndex;

    for (let i = 0; i < content.length; i += chunkSize) {
      const chunk = content.slice(i, i + chunkSize).trim();
      if (chunk) {
        chunks.push({ content: chunk, index });
        index++;
      }
    }

    return chunks;
  }
}
