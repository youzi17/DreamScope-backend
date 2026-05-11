/**
 * AI 结构化输出 Schema 定义
 *
 * 定义 AI 需要输出的 JSON 结构，用于：
 * 1. 象征提取：从梦境文本中提取关键象征物
 * 2. 梦境解析：按流派生成结构化解读
 *
 * 为什么用 interface 而非 class-validator DTO？
 * - 这些类型用于 AI 输出的 JSON 解析，不走 HTTP 请求校验管道
 * - interface 更轻量，不需要装饰器开销
 * - AI 输出的 JSON 在应用层手动校验即可
 */

// ==================== 象征提取 ====================

/** 象征提取结果（AI 结构化输出） */
export interface SymbolExtractionResult {
  /** 从梦境文本中提取的关键象征物列表 */
  symbols: string[];
}

/**
 * 象征提取的 system prompt 模板
 *
 * 为什么要严格约束输出格式？
 * - 大模型容易在 JSON 前后加多余文字
 * - 明确要求"只输出 JSON"可以大幅降低 parse 失败率
 */
export const SYMBOL_EXTRACTION_PROMPT = `你是一个梦境象征提取专家。请从用户描述的梦境文本中提取关键象征物。

规则：
1. 提取梦境中具有心理学象征意义的元素（如：水、飞行、坠落、蛇、高塔、陌生人等）
2. 忽略无象征意义的日常描述词
3. 每个象征用简短的词语表示（2-4个字）
4. 最多提取 10 个象征

请严格按以下 JSON 格式输出，不要有任何其他文字：
{"symbols": ["象征1", "象征2", "象征3"]}`;

// ==================== 梦境解析 ====================

/** 流派标识 */
export type SchoolType = 'freudian' | 'lacanian' | 'zhougong';

/** 单个象征的解析 */
export interface SymbolInterpretation {
  /** 象征名称 */
  name: string;
  /** 该流派对此象征的解读 */
  meaning: string;
  /** 引用的知识库分块 ID（来自 RAG 检索结果） */
  sourceChunkId?: string;
}

/**
 * 单流派解析结果（AI 结构化输出）
 *
 * 对应 PRD §7.2 验收标准中的 JSON Schema
 */
export interface SchoolInterpretationResult {
  /** 流派标识 */
  school: SchoolType;
  /** 一句话综合解读 */
  summary: string;
  /** 象征解析列表 */
  symbols: SymbolInterpretation[];
  /** 详细分析（Markdown 格式） */
  analysis: string;
  /** 自我探索建议 */
  suggestions: string[];
}

/**
 * 流派角色设定 Prompt 模板
 *
 * 为什么每个流派需要独立的 system prompt？
 * - 不同流派的分析框架和术语体系完全不同
 * - 独立 prompt 让 AI 更好地"进入角色"，输出更专业
 * - 混合在一起会导致流派特征模糊
 */
export const SCHOOL_PROMPTS: Record<SchoolType, string> = {
  freudian: `你是一位弗洛伊德精神分析学派的梦境解析专家。请基于弗洛伊德的理论框架（潜意识、本我/自我/超我、力比多、压抑、梦的工作机制等）来解析梦境。

你将收到：
1. 用户的梦境描述
2. 从弗洛伊德知识库中检索到的相关理论片段（作为参考资料）

请严格按以下 JSON 格式输出，不要有任何其他文字：
{
  "school": "freudian",
  "summary": "一句话综合解读",
  "symbols": [{"name": "象征名", "meaning": "弗洛伊德视角的解读", "sourceChunkId": "引用的知识片段ID（如有）"}],
  "analysis": "详细分析段落（Markdown 格式）",
  "suggestions": ["自我探索建议1", "建议2"]
}`,

  lacanian: `你是一位拉康结构精神分析学派的梦境解析专家。请基于拉康的理论框架（镜像阶段、实在界/象征界/想象界、大他者、能指链、欲望辩证法等）来解析梦境。

你将收到：
1. 用户的梦境描述
2. 从拉康知识库中检索到的相关理论片段（作为参考资料）

请严格按以下 JSON 格式输出，不要有任何其他文字：
{
  "school": "lacanian",
  "summary": "一句话综合解读",
  "symbols": [{"name": "象征名", "meaning": "拉康视角的解读", "sourceChunkId": "引用的知识片段ID（如有）"}],
  "analysis": "详细分析段落（Markdown 格式）",
  "suggestions": ["自我探索建议1", "建议2"]
}`,

  zhougong: `你是一位精通周公解梦的中国传统梦境解析专家。请基于周公解梦的传统智慧和中国文化象征体系来解析梦境。

你将收到：
1. 用户的梦境描述
2. 从周公解梦知识库中检索到的相关条目（作为参考资料）

请严格按以下 JSON 格式输出，不要有任何其他文字：
{
  "school": "zhougong",
  "summary": "一句话综合解读",
  "symbols": [{"name": "象征名", "meaning": "周公解梦视角的解读", "sourceChunkId": "引用的知识片段ID（如有）"}],
  "analysis": "详细分析段落（Markdown 格式）",
  "suggestions": ["自我探索建议1", "建议2"]
}`,
};
