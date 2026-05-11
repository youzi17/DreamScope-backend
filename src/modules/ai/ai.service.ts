import { Injectable, Inject, Logger } from '@nestjs/common';
import type {
  ChatProviderInterface,
  ChatMessage,
  ChatOptions,
  ChatResponse,
  ChatStreamEvent,
  TokenUsage,
} from './providers/ai-provider.interface';
import { TokenCounterService } from './services/token-counter.service';

/**
 * AI 服务主入口
 *
 * 职责：
 * 1. 模型选择与降级编排（主模型 → 备用模型 → 报错）
 * 2. 流式对话（chatStream）：返回 AsyncIterable，供 Controller 转 SSE
 * 3. 非流式对话（chat）：用于需要完整响应的场景
 * 4. 结构化输出（chatStructured）：AI 输出 JSON，自动解析
 *
 * 设计决策：
 * - 降级策略用简单的顺序尝试，不用熔断器（调用频率低，不需要）
 * - 超时控制通过 AbortController 实现，每个 Provider 调用有独立超时
 * - Token 用量统计委托给 TokenCounterService，职责分离
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  /** 降级链：按优先级排列的 Chat Provider 列表 */
  private readonly providers: ChatProviderInterface[];

  /** 单次调用超时时间（毫秒） */
  private readonly timeout: number = 30000;

  constructor(
    @Inject('CHAT_PROVIDERS')
    providers: ChatProviderInterface[],
    private readonly tokenCounter: TokenCounterService,
  ) {
    this.providers = providers;
    this.logger.log(
      `AiService 初始化: 降级链=[${providers.map((p) => p.modelName).join(' → ')}]`,
    );
  }

  /**
   * 流式对话（带降级）
   *
   * 按降级链顺序尝试，第一个成功的 Provider 返回结果。
   * 失败时自动切换到下一个 Provider，记录 warn 日志。
   *
   * @returns AsyncIterable<ChatStreamEvent>，供 Controller 转换为 SSE Observable
   */
  async *chatStream(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): AsyncIterable<ChatStreamEvent> {
    let lastError: Error | undefined;

    for (let i = 0; i < this.providers.length; i++) {
      const provider = this.providers[i];
      const isFallback = i > 0;
      let hasYielded = false;

      try {
        if (isFallback) {
          this.logger.warn(
            `降级到 ${provider.modelName}，上一个模型失败: ${lastError?.message}`,
          );
        }

        // 使用 AbortController 实现超时控制
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), this.timeout);

        try {
          let hasUsage = false;

          for await (const event of provider.chatStream(messages, options)) {
            // 检查是否已超时
            if (controller.signal.aborted) {
              throw new Error(
                `${provider.modelName} 流式调用超时 (${this.timeout}ms)`,
              );
            }

            yield event;

            // 标记已开始输出
            if (event.type === 'token' || event.type === 'tool_call') {
              hasYielded = true;
            }

            // 记录 Token 用量
            if (event.type === 'done' && event.usage) {
              hasUsage = true;
              this.tokenCounter.record(
                provider.modelName,
                event.usage,
                isFallback,
              );
            }
          }

          // 如果流正常结束但没有 usage 事件，记录一个空用量
          if (!hasUsage) {
            this.tokenCounter.record(
              provider.modelName,
              { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
              isFallback,
            );
          }

          // 成功完成，退出降级循环
          return;
        } finally {
          clearTimeout(timeoutId);
        }
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `${provider.modelName} 流式调用失败: ${lastError.message}`,
        );

        // 如果已经向前端输出了部分内容，不能降级（会导致内容重复）
        // 直接 yield error 事件并退出
        if (hasYielded) {
          this.logger.error(
            `流式输出中途失败且已有部分输出，无法降级: ${lastError.message}`,
          );
          yield {
            type: 'done',
            usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0 },
          };
          return;
        }
        // 未输出过内容，继续尝试下一个 Provider
      }
    }

    // 所有 Provider 都失败
    this.logger.error(`所有 AI 模型均不可用，最后错误: ${lastError?.message}`);
    throw new Error(`AI 服务不可用: ${lastError?.message ?? '所有模型均失败'}`);
  }

  /**
   * 非流式对话（带降级）
   *
   * 按降级链顺序尝试，返回第一个成功的结果。
   */
  async chat(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): Promise<ChatResponse> {
    let lastError: Error | undefined;

    for (let i = 0; i < this.providers.length; i++) {
      const provider = this.providers[i];
      const isFallback = i > 0;

      try {
        if (isFallback) {
          this.logger.warn(
            `降级到 ${provider.modelName}，上一个模型失败: ${lastError?.message}`,
          );
        }

        // 超时控制：用 Promise.race 实现
        const result = await this.withTimeout(
          provider.chat(messages, options),
          this.timeout,
          `${provider.modelName} 非流式调用超时 (${this.timeout}ms)`,
        );

        // 记录 Token 用量
        this.tokenCounter.record(provider.modelName, result.usage, isFallback);

        return result;
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        this.logger.warn(
          `${provider.modelName} 非流式调用失败: ${lastError.message}`,
        );
      }
    }

    // 所有 Provider 都失败
    this.logger.error(`所有 AI 模型均不可用，最后错误: ${lastError?.message}`);
    throw new Error(`AI 服务不可用: ${lastError?.message ?? '所有模型均失败'}`);
  }

  /**
   * 结构化输出（非流式 + JSON 解析）
   *
   * 内部调用 chat()，解析 AI 输出的 JSON。
   * 如果 JSON 解析失败，重试一次（temperature=0 提高稳定性）。
   *
   * 为什么不用流式？
   * - 结构化输出需要完整 JSON 才能 parse
   * - 流式时无法边流边 parse（JSON 不完整会报错）
   * - 非流式 + temperature=0 输出更稳定
   *
   * @param messages - 对话消息（system prompt 中应包含 JSON 格式约束）
   * @param description - 输出描述（用于错误日志）
   * @returns 解析后的 JSON 对象
   */
  async chatStructured<T>(
    messages: ChatMessage[],
    description = 'structured output',
  ): Promise<{ data: T; usage: TokenUsage }> {
    // 结构化输出使用 temperature=0，确保输出稳定
    const structuredOptions: ChatOptions = {
      temperature: 0,
      maxTokens: 2048,
    };

    // 第一次尝试
    const response = await this.chat(messages, structuredOptions);
    const parsed = this.tryParseJson<T>(response.content);

    if (parsed !== null) {
      return { data: parsed, usage: response.usage };
    }

    // JSON 解析失败，重试一次
    this.logger.warn(
      `${description} JSON 解析失败，重试一次。原始输出: ${response.content.substring(0, 200)}`,
    );

    const retryResponse = await this.chat(messages, structuredOptions);
    const retryParsed = this.tryParseJson<T>(retryResponse.content);

    if (retryParsed !== null) {
      // 合并两次调用的 Token 用量
      const totalUsage: TokenUsage = {
        promptTokens:
          response.usage.promptTokens + retryResponse.usage.promptTokens,
        completionTokens:
          response.usage.completionTokens +
          retryResponse.usage.completionTokens,
        totalTokens:
          response.usage.totalTokens + retryResponse.usage.totalTokens,
      };
      return { data: retryParsed, usage: totalUsage };
    }

    // 两次都失败
    throw new Error(
      `${description} 结构化输出解析失败（已重试）。原始输出: ${retryResponse.content.substring(0, 200)}`,
    );
  }

  /**
   * 尝试解析 JSON
   *
   * 兼容 AI 输出中可能包含的 markdown 代码块标记
   */
  private tryParseJson<T>(text: string): T | null {
    try {
      // 尝试直接解析
      return JSON.parse(text) as T;
    } catch {
      // 尝试提取 markdown 代码块中的 JSON
      const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
      if (jsonMatch?.[1]) {
        try {
          return JSON.parse(jsonMatch[1].trim()) as T;
        } catch {
          return null;
        }
      }

      // 尝试提取第一个 { 到最后一个 } 之间的内容
      const braceMatch = text.match(/\{[\s\S]*\}/);
      if (braceMatch) {
        try {
          return JSON.parse(braceMatch[0]) as T;
        } catch {
          return null;
        }
      }

      return null;
    }
  }

  /**
   * Promise 超时控制
   */
  private withTimeout<T>(
    promise: Promise<T>,
    ms: number,
    message: string,
  ): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(message)), ms);
      promise
        .then((value) => {
          clearTimeout(timer);
          resolve(value);
        })
        .catch((error: unknown) => {
          clearTimeout(timer);
          reject(error instanceof Error ? error : new Error(String(error)));
        });
    });
  }
}
