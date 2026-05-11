import {
  ChunkingStrategy,
  ChunkResult,
  ChunkingOptions,
  DEFAULT_CHUNKING_OPTIONS,
} from './chunking-strategy.interface';

/**
 * 固定长度分块策略
 *
 * 实现最简单的分块方式：按固定字符数切分。
 *
 * 优点：
 * - 实现简单，性能高
 * - 分块大小均匀，便于管理
 *
 * 缺点：
 * - 可能截断句子或段落，破坏语义完整性
 * - 不适合结构化文档（如书籍、论文）
 *
 * 适用场景：
 * - 结构均匀的文档（如日志、聊天记录）
 * - 对语义完整性要求不高的场景
 */
export class FixedLengthStrategy implements ChunkingStrategy {
  readonly name = 'fixed';

  chunk(content: string, options?: ChunkingOptions): ChunkResult[] {
    const { chunkSize, overlap } = {
      ...DEFAULT_CHUNKING_OPTIONS,
      ...options,
    };

    const chunks: ChunkResult[] = [];
    let index = 0;
    let start = 0;

    while (start < content.length) {
      const end = Math.min(start + chunkSize, content.length);
      const chunkContent = content.slice(start, end).trim();

      if (chunkContent.length > 0) {
        chunks.push({
          content: chunkContent,
          index,
        });
        index++;
      }

      // 移动到下一个分块起点（考虑重叠）
      start = end - overlap;
      // 防止无限循环（当 overlap >= chunkSize 时）
      if (start <= chunks[chunks.length - 1]?.content.length * -1) {
        start = end;
      }
    }

    return chunks;
  }
}
