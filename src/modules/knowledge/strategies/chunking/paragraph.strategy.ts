import {
  ChunkingStrategy,
  ChunkResult,
  ChunkingOptions,
  DEFAULT_CHUNKING_OPTIONS,
} from './chunking-strategy.interface';

/**
 * 按段落分块策略
 *
 * 按段落边界切分，保留语义完整性。
 *
 * 优点：
 * - 保留段落语义完整性
 * - 适合书籍、论文等结构化文档
 *
 * 缺点：
 * - 段落长度不均，可能超出 chunkSize 限制
 * - 需要处理超长段落（合并或拆分）
 *
 * 适用场景：
 * - 书籍、论文、文章
 * - 对语义完整性要求较高的场景
 */
export class ParagraphStrategy implements ChunkingStrategy {
  readonly name = 'paragraph';

  chunk(content: string, options?: ChunkingOptions): ChunkResult[] {
    const { chunkSize, overlap } = {
      ...DEFAULT_CHUNKING_OPTIONS,
      ...options,
    };

    // 按段落分割（支持多种段落分隔符）
    const paragraphs = content
      .split(/\n\s*\n|\n(?=[A-Z\u4e00-\u9fa5])/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);

    const chunks: ChunkResult[] = [];
    let currentChunk = '';
    let index = 0;

    for (const paragraph of paragraphs) {
      // 如果当前段落 + 新段落不超过限制，合并
      if (currentChunk.length + paragraph.length + 1 <= chunkSize) {
        currentChunk += (currentChunk ? '\n\n' : '') + paragraph;
      } else {
        // 保存当前分块
        if (currentChunk) {
          chunks.push({ content: currentChunk, index });
          index++;
        }

        // 如果段落本身超长，需要拆分
        if (paragraph.length > chunkSize) {
          const subChunks = this.splitLongParagraph(
            paragraph,
            chunkSize,
            overlap,
          );
          for (const subChunk of subChunks) {
            chunks.push({ content: subChunk, index });
            index++;
          }
          currentChunk = '';
        } else {
          currentChunk = paragraph;
        }
      }
    }

    // 保存最后一个分块
    if (currentChunk) {
      chunks.push({ content: currentChunk, index });
    }

    return chunks;
  }

  /**
   * 拆分超长段落
   *
   * 按句子边界拆分，避免截断句子。
   */
  private splitLongParagraph(
    paragraph: string,
    chunkSize: number,
    overlap: number,
  ): string[] {
    // 按句子分割（支持中英文句号、问号、感叹号）
    const sentences = paragraph
      .split(/(?<=[。！？.!?])\s*/)
      .filter((s) => s.length > 0);

    const chunks: string[] = [];
    let currentChunk = '';

    for (const sentence of sentences) {
      if (currentChunk.length + sentence.length <= chunkSize) {
        currentChunk += sentence;
      } else {
        if (currentChunk) {
          chunks.push(currentChunk);
        }
        // 如果句子本身超长，强制按字符切分
        if (sentence.length > chunkSize) {
          for (let i = 0; i < sentence.length; i += chunkSize - overlap) {
            chunks.push(sentence.slice(i, i + chunkSize));
          }
          currentChunk = '';
        } else {
          currentChunk = sentence;
        }
      }
    }

    if (currentChunk) {
      chunks.push(currentChunk);
    }

    return chunks;
  }
}
