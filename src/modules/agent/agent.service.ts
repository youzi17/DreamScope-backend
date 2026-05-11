import { Injectable, Logger } from '@nestjs/common';
import { AiService } from '../ai/ai.service';
import {
  ChatMessage,
  ChatToolCall,
  TokenUsage,
} from '../ai/providers/ai-provider.interface';
import { Conversation } from '../conversation/entities/conversation.entity';
import { Message } from '../conversation/entities/message.entity';
import { ConversationService } from '../conversation/conversation.service';
import { Dream } from '../dream/entities/dream.entity';
import { DreamService } from '../dream/dream.service';
import { User } from '../user/entities/user.entity';
import { AgentEventDto, AgentUsageDto } from './dto/agent-event.dto';
import { ToolRegistry } from './tools/tool-registry';
import { ContextManagerService } from './services/context-manager.service';
import { PromptBuilderService } from './services/prompt-builder.service';
import { IntentClassifierService } from './services/intent-classifier.service';
import { StatisticsPipelineService } from './services/statistics-pipeline.service';
import { ComparisonPipelineService } from './services/comparison-pipeline.service';
import { AgentToolExecutionResult } from './interfaces/tool.interface';
import { ContextRetrievalService } from '../memory/services/context-retrieval.service';
import { ConversationSummaryService } from '../memory/services/conversation-summary.service';

interface ToolArgumentParseResult {
  success: boolean;
  arguments: Record<string, unknown>;
  errorMessage?: string;
}

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);
  private readonly maxIterations = 6;

  constructor(
    private readonly aiService: AiService,
    private readonly toolRegistry: ToolRegistry,
    private readonly contextManager: ContextManagerService,
    private readonly promptBuilder: PromptBuilderService,
    private readonly conversationService: ConversationService,
    private readonly dreamService: DreamService,
    private readonly contextRetrievalService: ContextRetrievalService,
    private readonly conversationSummaryService: ConversationSummaryService,
    private readonly intentClassifier: IntentClassifierService,
    private readonly statisticsPipeline: StatisticsPipelineService,
    private readonly comparisonPipeline: ComparisonPipelineService,
  ) {}

  async *interpretDream(
    dream: Dream,
    conversation: Conversation,
    user: User | null,
  ): AsyncIterable<AgentEventDto> {
    const initialUserPrompt = this.promptBuilder.buildDreamUserPrompt(dream);
    await this.conversationService.createUserMessage(
      conversation.id,
      initialUserPrompt,
    );

    const modelMessages: ChatMessage[] = [
      {
        role: 'user',
        content: initialUserPrompt,
      },
    ];

    // 收集 symbol_extract Tool 返回的象征列表，用于解析完成后回写到 Dream

    for await (const event of this.runLoop({
      conversation,
      systemPrompt: this.promptBuilder.buildInterpretationSystemPrompt(
        user,
        dream,
      ),
      modelMessages,
    })) {
      // 从 tool_result 事件中收集 symbol_extract 的结果
      yield event;
    }

    // 异步回写象征到 Dream（辅助功能，失败不阻断）
    await this.writeBackSymbols(dream.id, conversation.id);
  }

  /**
   * 从已持久化的 symbol_extract Tool 消息中提取象征列表，回写到 Dream.symbols
   * 辅助功能，失败不阻断主流程
   */
  private async writeBackSymbols(
    dreamId: string,
    conversationId: string,
  ): Promise<void> {
    try {
      const messages = await this.conversationService.findToolMessages(
        conversationId,
        'symbol_extract',
      );
      const symbols: string[] = [];
      for (const msg of messages) {
        try {
          const parsed = JSON.parse(msg.content) as { symbols?: string[] };
          if (Array.isArray(parsed.symbols)) {
            symbols.push(...parsed.symbols);
          }
        } catch {
          // 单条消息解析失败，跳过
        }
      }
      // 去重
      const unique = [...new Set(symbols)];
      if (unique.length > 0) {
        await this.dreamService.updateSymbols(dreamId, unique);
      }
    } catch (error) {
      this.logger.warn(
        `象征回写失败: dreamId=${dreamId}, error=${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async refreshConversationSummary(
    conversation: Conversation,
  ): Promise<void> {
    try {
      const messages = await this.conversationService.getMessages(
        conversation.id,
        conversation.userId,
      );
      await this.conversationSummaryService.refreshFromMessages({
        conversationId: conversation.id,
        userId: conversation.userId,
        dreamId: conversation.dreamId,
        messages: messages.map((message) => ({
          role: message.role,
          content: message.content,
          toolName: message.toolName,
        })),
        updatedBy: 'agent',
      });
    } catch (error) {
      this.logger.warn(
        `会话摘要刷新失败: conversationId=${conversation.id}, error=${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  /**
   * 追问对话（带意图路由）
   *
   * 改造点：在 contextRetrieval 之前先做意图分类，根据意图分发到不同 Pipeline。
   * 为什么在 contextRetrieval 之前分类？
   * - 统计和对比 Pipeline 不需要记忆上下文检索，跳过可节省 200-500ms 延迟
   * - 意图分类只需要用户输入 + 梦境标题 + 最近消息，不依赖记忆上下文
   */
  async *continueConversation(
    dream: Dream,
    conversation: Conversation,
    user: User | null,
    history: Message[],
    userInput: string,
  ): AsyncIterable<AgentEventDto> {
    // 1. 持久化用户消息（所有 Pipeline 共用）
    const persistedUserMessage = await this.conversationService.createUserMessage(
      conversation.id,
      userInput,
    );
    const fullHistory = [...history, persistedUserMessage];

    // 2. 意图分类（失败时降级为追问，不影响现有行为）
    const classification = await this.intentClassifier.classify(
      userInput,
      dream,
      fullHistory,
    );

    this.logger.log(
      `意图路由: intent=${classification.intent}, conversation=${conversation.id}`,
    );

    // 3. 根据意图分发到不同 Pipeline
    switch (classification.params.type) {
      case 'statistics': {
        yield* this.statisticsPipeline.execute(
          conversation.userId,
          conversation.id,
          userInput,
          classification.params.data,
        );
        return;
      }

      case 'comparison': {
        yield* this.comparisonPipeline.execute(
          conversation.userId,
          conversation.id,
          dream,
          userInput,
          classification.params.data,
        );
        return;
      }

      case 'follow_up':
      default: {
        // 走现有的 Agent ReAct 循环（完全不变）
        yield* this.handleFollowUp(
          dream,
          conversation,
          user,
          fullHistory,
          userInput,
        );
        return;
      }
    }
  }

  /**
   * 追问 Pipeline（原 continueConversation 的核心逻辑，提取为独立方法）
   *
   * 保持原有行为不变：contextRetrieval → buildContext → runLoop
   */
  private async *handleFollowUp(
    dream: Dream,
    conversation: Conversation,
    user: User | null,
    fullHistory: Message[],
    userInput: string,
  ): AsyncIterable<AgentEventDto> {
    const retrievedContext =
      await this.contextRetrievalService.retrieveForConversation({
        userId: conversation.userId,
        conversationId: conversation.id,
        query: userInput,
        recentMessages: fullHistory,
      });

    const prelude = [
      retrievedContext.route.labels.includes('knowledge_rag')
        ? '当前问题带有知识依据诉求，必要时优先调用 knowledge_search 工具补充理论或出处。'
        : null,
      retrievedContext.profileContext
        ? `以下是当前用户的结构化画像，请优先将其视为稳定事实：\n${retrievedContext.profileContext}`
        : null,
      retrievedContext.summaryContext
        ? `以下是当前会话摘要，请延续它而不是重复整段解释：\n${retrievedContext.summaryContext}`
        : null,
      retrievedContext.memoryContext
        ? `以下是命中的长期记忆条目，请只在相关时引用，不要生硬复述：\n${retrievedContext.memoryContext}`
        : null,
      retrievedContext.mediaContext
        ? `以下是命中的媒体记忆，请结合图片或附件描述理解用户上下文：\n${retrievedContext.mediaContext}`
        : null,
    ].filter((item): item is string => item !== null);

    const modelMessages = this.contextManager.buildContext(fullHistory, prelude);

    yield* this.runLoop({
      conversation,
      systemPrompt: this.promptBuilder.buildConversationSystemPrompt(user, dream),
      modelMessages,
    });
  }

  private async *runLoop(params: {
    conversation: Conversation;
    systemPrompt: string;
    modelMessages: ChatMessage[];
  }): AsyncIterable<AgentEventDto> {
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content: params.systemPrompt,
      },
      ...params.modelMessages,
    ];

    let usage = this.createEmptyUsage();

    for (let iteration = 1; iteration <= this.maxIterations; iteration++) {
      yield {
        type: 'thinking',
        content: `正在进行第 ${iteration} 轮推理`,
      };

      /**
       * 已知限制：当前使用非流式 chat() 获取最终回答，再 chunkText 模拟流式
       * 原因：ReAct 循环中每轮都需要判断 AI 返回的是 tool_call 还是 text，
       * 流式模式下需要等流结束才能确定，增加复杂度
       * TODO: 后续可在最后一轮（无 tool_call）时切换为 chatStream() 实现真流式
       */
      const response = await this.aiService.chat(messages, {
        temperature: 0.2,
        maxTokens: 1500,
        tools: this.toolRegistry.toOpenAITools(),
      });

      usage = this.accumulateUsage(usage, response.usage, 0);

      if (response.toolCalls && response.toolCalls.length > 0) {
        messages.push({
          role: 'assistant',
          content: response.content.length > 0 ? response.content : null,
          toolCalls: response.toolCalls,
        });

        for (const toolCall of response.toolCalls) {
          const parsedArguments = this.tryParseToolArguments(toolCall);
          yield {
            type: 'tool_call',
            toolCall: {
              id: toolCall.id,
              name: toolCall.name,
              arguments: parsedArguments.arguments,
            },
          };

          const result = await this.handleToolCall(
            params.conversation.id,
            toolCall,
            parsedArguments,
          );

          usage = this.accumulateUsage(usage, null, 1);

          messages.push({
            role: 'tool',
            content: result.content,
            toolCallId: toolCall.id,
          });

          yield {
            type: 'tool_result',
            name: toolCall.name,
            summary: result.summary,
          };
        }

        continue;
      }

      const finalContent = response.content.trim();
      if (finalContent.length === 0) {
        throw new Error('Agent 未生成最终回答');
      }

      await this.conversationService.createAssistantMessage(
        params.conversation.id,
        finalContent,
        response.usage.completionTokens,
      );
      await this.refreshConversationSummary(params.conversation);

      for (const chunk of this.chunkText(finalContent)) {
        yield {
          type: 'token',
          content: chunk,
        };
      }

      yield {
        type: 'done',
        usage,
      };
      return;
    }

    throw new Error(`Agent 超过最大迭代次数 ${this.maxIterations}`);
  }

  private async handleToolCall(
    conversationId: string,
    toolCall: ChatToolCall,
    parsedArguments: ToolArgumentParseResult,
  ): Promise<AgentToolExecutionResult> {
    if (!parsedArguments.success) {
      const failureResult = this.buildToolFailureResult(
        toolCall.name,
        parsedArguments.errorMessage ?? '工具参数解析失败',
      );
      await this.persistToolResult(conversationId, toolCall, failureResult);
      return failureResult;
    }

    try {
      const executionResult = await this.executeTool(
        conversationId,
        toolCall,
        parsedArguments.arguments,
      );
      return executionResult;
    } catch (error) {
      const failureReason = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Tool 执行失败: tool=${toolCall.name}, reason=${failureReason}`);
      const failureResult = this.buildToolFailureResult(toolCall.name, failureReason);
      await this.persistToolResult(conversationId, toolCall, failureResult);
      return failureResult;
    }
  }

  private async executeTool(
    conversationId: string,
    toolCall: ChatToolCall,
    parsedArguments: Record<string, unknown>,
  ): Promise<AgentToolExecutionResult> {
    const tool = this.toolRegistry.getByName(toolCall.name);
    if (!tool) {
      throw new Error(`未知工具: ${toolCall.name}`);
    }

    const result = await tool.execute(parsedArguments);
    await this.persistToolResult(conversationId, toolCall, result);

    this.logger.debug(
      `Tool 执行完成: conversationId=${conversationId}, tool=${toolCall.name}`,
    );
    return result;
  }

  private async persistToolResult(
    conversationId: string,
    toolCall: ChatToolCall,
    result: AgentToolExecutionResult,
  ): Promise<void> {
    await this.conversationService.createToolMessage({
      conversationId,
      toolName: toolCall.name,
      toolCallId: toolCall.id,
      content: result.content,
      sources: result.sources,
    });
  }

  private tryParseToolArguments(
    toolCall: ChatToolCall,
  ): ToolArgumentParseResult {
    try {
      const parsed = JSON.parse(toolCall.arguments) as unknown;
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        throw new Error('工具参数必须是 JSON 对象');
      }
      return {
        success: true,
        arguments: parsed as Record<string, unknown>,
      };
    } catch (error) {
      const errorMessage =
        error instanceof Error ? error.message : '工具参数解析失败';
      this.logger.warn(`Tool 参数解析失败: tool=${toolCall.name}, reason=${errorMessage}`);
      return {
        success: false,
        arguments: {
          rawArguments: toolCall.arguments,
        },
        errorMessage,
      };
    }
  }

  private buildToolFailureResult(
    toolName: string,
    failureReason: string,
  ): AgentToolExecutionResult {
    return {
      content: `工具 ${toolName} 调用失败：${failureReason}`,
      summary: `${toolName} 调用失败，Agent 将基于现有上下文继续回答`,
    };
  }

  private createEmptyUsage(): AgentUsageDto {
    return {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      toolCalls: 0,
    };
  }

  private accumulateUsage(
    current: AgentUsageDto,
    usage: TokenUsage | null,
    toolCallsToAdd: number,
  ): AgentUsageDto {
    return {
      promptTokens: current.promptTokens + (usage?.promptTokens ?? 0),
      completionTokens:
        current.completionTokens + (usage?.completionTokens ?? 0),
      totalTokens: current.totalTokens + (usage?.totalTokens ?? 0),
      toolCalls: current.toolCalls + toolCallsToAdd,
    };
  }

  private chunkText(content: string): string[] {
    const chunks: string[] = [];
    for (let index = 0; index < content.length; index += 24) {
      chunks.push(content.slice(index, index + 24));
    }
    return chunks;
  }
}





