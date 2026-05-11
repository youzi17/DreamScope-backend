import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import type {
  ChatProviderInterface,
  ChatMessage,
  ChatOptions,
  ChatResponse,
  ChatStreamEvent,
  ChatToolCall,
  ToolDefinition,
} from './ai-provider.interface';

/**
 * 通义千问 Chat Provider
 *
 * 使用阿里云 DashScope OpenAI 兼容接口，与 QwenEmbeddingProvider 共享 API Key。
 *
 * 为什么和 Embedding Provider 分开而非合并？
 * - Chat 和 Embedding 是两个独立的接口（ChatProviderInterface vs AiProviderInterface）
 * - 职责单一：一个类只做一件事
 * - 可以独立配置模型参数（如 Chat 用 qwen-max，Embedding 用 text-embedding-v4）
 *
 * 默认模型：qwen-max（通义千问最强模型）
 */
@Injectable()
export class QwenChatProvider implements ChatProviderInterface {
  private readonly logger = new Logger(QwenChatProvider.name);
  private readonly client: OpenAI;
  readonly modelName: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('DASHSCOPE_API_KEY');
    if (!apiKey) {
      throw new Error('DASHSCOPE_API_KEY 环境变量未设置');
    }

    this.client = new OpenAI({
      apiKey,
      baseURL: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    });

    this.modelName = this.configService.get<string>(
      'QWEN_CHAT_MODEL',
      'qwen-max',
    );

    this.logger.log(`QwenChatProvider 初始化: model=${this.modelName}`);
  }

  /**
   * 流式对话
   *
   * 使用 OpenAI SDK 的 stream 模式，逐 token 返回。
   * 最后一个事件携带 usage 统计。
   */
  async *chatStream(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): AsyncIterable<ChatStreamEvent> {
    const model = options?.model ?? this.modelName;

    this.logger.debug(`流式调用: model=${model}, messages=${messages.length}`);

    const stream = await this.client.chat.completions.create({
      model,
      messages: this.mapMessages(messages),
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 2048,
      tools: this.mapTools(options?.tools),
      stream: true,
      // 请求 stream 模式下返回 usage（DashScope 兼容接口支持）
      stream_options: { include_usage: true },
    });

    const pendingToolCalls = new Map<number, ChatToolCall>();

    for await (const chunk of stream) {
      const delta = chunk.choices[0]?.delta;

      for (const toolCallPart of delta?.tool_calls ?? []) {
        const index = toolCallPart.index ?? 0;
        const current = pendingToolCalls.get(index) ?? {
          id: '',
          name: '',
          arguments: '',
        };

        if (toolCallPart.id) {
          current.id = toolCallPart.id;
        }

        if (toolCallPart.function?.name) {
          current.name += toolCallPart.function.name;
        }

        if (toolCallPart.function?.arguments) {
          current.arguments += toolCallPart.function.arguments;
        }

        pendingToolCalls.set(index, current);
      }

      // 有内容片段时 yield token 事件
      if (delta?.content) {
        yield { type: 'token', token: delta.content };
      }

      if (chunk.choices[0]?.finish_reason === 'tool_calls') {
        for (const [, toolCall] of [...pendingToolCalls.entries()].sort(
          ([left], [right]) => left - right,
        )) {
          yield {
            type: 'tool_call',
            toolCall,
          };
        }
      }

      // 流结束时 yield done 事件（携带 usage）
      if (chunk.choices[0]?.finish_reason) {
        yield {
          type: 'done',
          usage: chunk.usage
            ? {
                promptTokens: chunk.usage.prompt_tokens,
                completionTokens: chunk.usage.completion_tokens,
                totalTokens: chunk.usage.total_tokens,
              }
            : undefined,
        };
      }
    }
  }

  /**
   * 非流式对话
   *
   * 用于结构化输出等需要完整响应的场景。
   * 结构化输出时建议 temperature=0，确保输出稳定。
   */
  async chat(
    messages: ChatMessage[],
    options?: ChatOptions,
  ): Promise<ChatResponse> {
    const model = options?.model ?? this.modelName;

    this.logger.debug(
      `非流式调用: model=${model}, messages=${messages.length}`,
    );

    const response = await this.client.chat.completions.create({
      model,
      messages: this.mapMessages(messages),
      temperature: options?.temperature ?? 0.7,
      max_tokens: options?.maxTokens ?? 2048,
      tools: this.mapTools(options?.tools),
      stream: false,
    });

    const message = response.choices[0]?.message;
    const content = message?.content ?? '';
    const usage = response.usage;
    const toolCalls =
      message?.tool_calls?.flatMap((toolCall) =>
        toolCall.type === 'function'
          ? [
              {
                id: toolCall.id,
                name: toolCall.function.name,
                arguments: toolCall.function.arguments,
              },
            ]
          : [],
      ) ?? [];

    return {
      content,
      toolCalls,
      usage: {
        promptTokens: usage?.prompt_tokens ?? 0,
        completionTokens: usage?.completion_tokens ?? 0,
        totalTokens: usage?.total_tokens ?? 0,
      },
    };
  }

  private mapMessages(
    messages: ChatMessage[],
  ): OpenAI.Chat.Completions.ChatCompletionMessageParam[] {
    return messages.map((message) => {
      if (message.role === 'system') {
        return {
          role: 'system',
          content: message.content ?? '',
        };
      }

      if (message.role === 'user') {
        return {
          role: 'user',
          content: message.content ?? '',
        };
      }

      if (message.role === 'tool') {
        if (!message.toolCallId) {
          throw new Error('tool 消息缺少 toolCallId');
        }

        return {
          role: 'tool',
          content: message.content ?? '',
          tool_call_id: message.toolCallId,
        };
      }

      const assistantMessage: OpenAI.Chat.Completions.ChatCompletionAssistantMessageParam =
        {
          role: 'assistant',
        };

      if (message.content !== null) {
        assistantMessage.content = message.content;
      }

      if (message.toolCalls && message.toolCalls.length > 0) {
        assistantMessage.tool_calls = message.toolCalls.map((toolCall) => ({
          id: toolCall.id,
          type: 'function',
          function: {
            name: toolCall.name,
            arguments: toolCall.arguments,
          },
        }));
      }

      if (!assistantMessage.content && !assistantMessage.tool_calls) {
        assistantMessage.content = '';
      }

      return assistantMessage;
    });
  }

  private mapTools(
    tools?: ToolDefinition[],
  ): OpenAI.Chat.Completions.ChatCompletionTool[] | undefined {
    return tools?.map((tool) => ({
      type: 'function',
      function: {
        name: tool.function.name,
        description: tool.function.description,
        parameters: tool.function.parameters,
      },
    }));
  }
}

