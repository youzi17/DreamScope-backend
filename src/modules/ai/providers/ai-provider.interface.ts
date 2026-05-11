/**
 * AI Provider 接口
 *
 * 统一的 AI 服务接口，屏蔽具体模型差异。
 * Embedding 和 Chat 分离为两个独立接口：
 * - AiProviderInterface：Embedding 能力（M2 知识库引擎依赖）
 * - ChatProviderInterface：Chat 能力（M4 梦境解析依赖）
 *
 * 设计决策：
 * - 分离接口，因为 Embedding 和 Chat 可以选择不同的模型
 * - 策略模式，新增模型只需实现接口，不改业务代码
 */
export interface AiProviderInterface {
  /**
   * 生成文本的 Embedding 向量
   *
   * @param texts - 待向量化的文本数组（批量）
   * @returns 向量数组，与输入文本一一对应
   */
  embed(texts: string[]): Promise<number[][]>;

  /**
   * 生成单个文本的 Embedding 向量
   *
   * @param text - 待向量化的文本
   * @returns 向量
   */
  embedOne(text: string): Promise<number[]>;
}

// ==================== Chat 相关类型 ====================

/** OpenAI Function Calling Tool 定义 */
export interface ToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

/** Tool 调用信息 */
export interface ChatToolCall {
  id: string;
  name: string;
  arguments: string;
}

/** 对话消息角色 */
export type ChatRole = 'system' | 'user' | 'assistant' | 'tool';

/** 对话消息 */
export interface ChatMessage {
  role: ChatRole;
  content: string | null;
  /** Tool 消息需要带 toolCallId，保持和 OpenAI 协议一致 */
  toolCallId?: string;
  /** assistant 消息可带 toolCalls，让 ReAct 循环能把上轮决策完整喂回模型 */
  toolCalls?: ChatToolCall[];
}

/**
 * Chat 调用选项
 *
 * 为什么 temperature 默认 0.7？
 * - 梦境解析需要一定的创造性，但不能太发散
 * - 0.7 是创造性和一致性的平衡点
 * - 结构化输出（象征提取）时应设为 0，确保稳定性
 */
export interface ChatOptions {
  /** 温度，控制随机性，0-1，默认 0.7 */
  temperature?: number;
  /** 最大输出 Token 数，默认 2048 */
  maxTokens?: number;
  /** 覆盖 Provider 默认模型名称 */
  model?: string;
  /** 可供模型调用的工具定义 */
  tools?: ToolDefinition[];
}

/** Token 用量统计 */
export interface TokenUsage {
  /** 输入 Token 数 */
  promptTokens: number;
  /** 输出 Token 数 */
  completionTokens: number;
  /** 总 Token 数 */
  totalTokens: number;
}

/** 非流式 Chat 响应 */
export interface ChatResponse {
  /** AI 生成的文本 */
  content: string;
  /** AI 请求调用的 Tool 列表 */
  toolCalls?: ChatToolCall[];
  /** Token 用量 */
  usage: TokenUsage;
}

export interface ChatTokenStreamEvent {
  type: 'token';
  token: string;
}

export interface ChatToolCallStreamEvent {
  type: 'tool_call';
  toolCall: ChatToolCall;
}

export interface ChatDoneStreamEvent {
  type: 'done';
  usage?: TokenUsage;
}

/** 流式 Chat 事件（每次 yield 一个） */
export type ChatStreamEvent =
  | ChatTokenStreamEvent
  | ChatToolCallStreamEvent
  | ChatDoneStreamEvent;

/**
 * Chat Provider 接口
 *
 * 每个 AI 模型实现此接口，AiService 通过策略模式调用。
 * 降级时按优先级顺序尝试不同的 Provider。
 */
export interface ChatProviderInterface {
  /** Provider 标识名，用于日志和降级记录 */
  readonly modelName: string;

  /**
   * 流式对话
   * 返回 AsyncIterable，每次 yield 一个 ChatStreamEvent
   */
  chatStream(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): AsyncIterable<ChatStreamEvent>;

  /**
   * 非流式对话（用于结构化输出等需要完整响应的场景）
   */
  chat(messages: ChatMessage[], options?: ChatOptions): Promise<ChatResponse>;
}

// ==================== Embedding 配置 ====================

/**
 * Embedding 配置
 *
 * 为什么选择 1024 维度？
 * - text-embedding-v4 默认 1024 维度
 * - 性能与成本的最佳平衡点，适用于绝大多数语义检索任务
 * - 更高维度（1536/2048）会带来存储和计算开销的显著增加
 */
export interface EmbeddingConfig {
  /** 模型名称，默认 text-embedding-v4 */
  model: string;
  /** 向量维度，默认 1024 */
  dimension: number;
  /** 批次大小，text-embedding-v4 最大 10 */
  batchSize: number;
  /** 并发请求数，避免触发 API 限流 */
  concurrency: number;
}

/**
 * 默认 Embedding 配置
 */
export const DEFAULT_EMBEDDING_CONFIG: EmbeddingConfig = {
  model: 'text-embedding-v4',
  dimension: 1024,
  batchSize: 10,
  concurrency: 3,
};
