/**
 * 分块策略接口
 *
 * 文档分块是 RAG 系统的关键步骤，直接影响检索质量。
 * 不同的文档类型适合不同的分块策略。
 *
 * 设计决策：
 * - 使用策略模式，方便扩展新的分块算法
 * - 每个策略返回 ChunkResult 数组，包含内容和元数据
 * - 分块大小需要平衡：太小丢失上下文，太大检索精度下降
 */

/**
 * 分块结果
 */
export interface ChunkResult {
  /** 分块内容 */
  content: string;
  /** 分块序号（从 0 开始） */
  index: number;
  /** 元数据（可选，如章节标题） */
  metadata?: Record<string, unknown>;
}

/**
 * 分块策略接口
 */
export interface ChunkingStrategy {
  /**
   * 分块策略名称
   */
  readonly name: string;

  /**
   * 将文档内容分块
   *
   * @param content - 文档原始内容
   * @param options - 分块选项（如块大小、重叠等）
   * @returns 分块结果数组
   */
  chunk(content: string, options?: ChunkingOptions): ChunkResult[];
}

/**
 * 分块选项
 */
export interface ChunkingOptions {
  /** 每个分块的最大字符数 */
  chunkSize?: number;
  /** 分块之间的重叠字符数（防止语义被截断） */
  overlap?: number;
}

/**
 * 默认分块选项
 *
 * 为什么选择 500 字符？
 * - text-embedding-v4 单批次最大 8192 Token
 * - 中文约 1.5 字符/Token，500 字符 ≈ 333 Token
 * - 留有余量，避免超出 Token 限制
 *
 * 为什么选择 50 字符重叠？
 * - 防止关键信息被截断在分块边界
 * - 重叠部分确保上下文连续性
 */
export const DEFAULT_CHUNKING_OPTIONS: Required<ChunkingOptions> = {
  chunkSize: 500,
  overlap: 50,
};
