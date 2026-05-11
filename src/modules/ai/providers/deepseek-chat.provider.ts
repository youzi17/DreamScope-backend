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
 * DeepSeek Chat Provider
 *
 * 使用 DeepSeek OpenAI 兼容接口。
 * 作为降级备用模型：当通义千问不可用时自动切换到 DeepSeek。
 *
 * 为什么选 DeepSeek 作为备用？
 * - 性价比高，中文能力强
 * - OpenAI 兼容接口，代码复用度高
 * - 与通义千问互为独立服务商，不会同时故障
 *
 * 默认模型：deepseek-chat
 */
@Injectable()
export class DeepSeekChatProvider implements ChatProviderInterface {
  private readonly logger = new Logger(DeepSeekChatProvider.name);
  private readonly client: OpenAI;
  readonly modelName: string;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('DEEPSEEK_API_KEY');
    if (!apiKey) {
      // 备用模型允许不配置，启动时只 warn 不 throw
      this.logger.warn('DEEPSEEK_API_KEY 未设置，DeepSeek 降级不可用');
    }

    this.client = new OpenAI({
      apiKey: apiKey ?? '',
      baseURL: 'https://api.deepseek.com',
    });

    this.modelName = this.configService.get<string>(
      'DEEPSEEK_CHAT_MODEL',
      'deepseek-chat',
    );

    this.logger.log(`DeepSeekChatProvider 初始化: model=${this.modelName}`);
  }

  /**
   * 流式对话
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

