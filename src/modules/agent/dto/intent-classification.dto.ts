/**
 * 意图分类 DTO
 *
 * 定义对话意图类型和分类结果，用于意图路由器将用户消息
 * 分发到不同的处理 Pipeline。
 *
 * 为什么意图分类放在 agent 模块而非 memory 模块？
 * - memory 模块的 QueryRouterService 是记忆检索决策（低风险，正则即可）
 * - 这里是 Pipeline 编排决策（高风险，错误分类会走错流程），属于 agent 层职责
 */

// ==================== 意图类型 ====================

/**
 * 对话意图类型
 *
 * dream_follow_up  — 对当前梦境的追问、补充、深入探讨（走 Agent ReAct 循环）
 * statistics_query  — 统计类查询：梦境数量、情绪趋势、象征排行等（走固定 Pipeline）
 * dream_comparison  — 多个梦境之间的对比分析（走固定 Pipeline）
 */
export type IntentType =
  | 'dream_follow_up'
  | 'statistics_query'
  | 'dream_comparison';

// ==================== Pipeline 参数 ====================

/** 统计查询类型 */
export type StatisticsQueryType =
  | 'emotion_trend'
  | 'symbol_rank'
  | 'overview'
  | 'dream_count';

/** 统计查询 Pipeline 参数 */
export interface StatisticsQueryParams {
  /** 查询类型 */
  queryType: StatisticsQueryType;
  /** 时间范围描述（自然语言，如"上周"、"最近一个月"），由 Pipeline 映射为具体参数 */
  timeRange: string;
  /** 数量限制（象征排行用） */
  limit: number;
}

/** 梦境对比 Pipeline 参数 */
export interface DreamComparisonParams {
  /** 用户提到的梦境关键词/描述，用于搜索定位要对比的梦境 */
  dreamKeywords: string[];
  /** 是否包含当前会话关联的梦境作为对比基准 */
  includeCurrentDream: boolean;
}

// ==================== 意图参数联合类型 ====================

/**
 * 意图参数（带类型标签的联合类型）
 *
 * 为什么用 discriminated union 而非 optional 字段？
 * - 类型安全：switch(params.type) 后 TypeScript 自动收窄类型
 * - 避免运行时判断 "statisticsParams 存在吗？comparisonParams 存在吗？"
 */
export type IntentParams =
  | { type: 'follow_up' }
  | { type: 'statistics'; data: StatisticsQueryParams }
  | { type: 'comparison'; data: DreamComparisonParams };

// ==================== 分类结果 ====================

/** LLM 意图分类器的输出结构 */
export interface IntentClassificationResult {
  /** 识别到的意图类型 */
  intent: IntentType;
  /** 分类理由（供调试日志用，不影响业务逻辑） */
  reason: string;
  /** Pipeline 所需的结构化参数 */
  params: IntentParams;
}
