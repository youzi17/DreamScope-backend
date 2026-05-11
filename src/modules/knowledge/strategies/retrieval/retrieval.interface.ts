/**
 * 检索结果
 *
 * 统一的检索结果格式，包含内容和相似度分数。
 */
export interface RetrievalResult {
  /** 分块 ID */
  chunkId: string;
  /** 文档 ID */
  documentId: string;
  /** 分块内容 */
  content: string;
  /** 相似度分数（0-1，越高越相似） */
  score: number;
  /** 来源（可选，如文档标题） */
  source?: string;
}

/**
 * 检索选项
 */
export interface RetrievalOptions {
  /** 返回结果数量 */
  topK: number;
  /** 心理学派筛选（可选） */
  school?: string;
}

/**
 * 默认检索选项
 */
export const DEFAULT_RETRIEVAL_OPTIONS: RetrievalOptions = {
  topK: 10,
};
