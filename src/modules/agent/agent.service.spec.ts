import { AgentService } from './agent.service';
import { AiService } from '../ai/ai.service';
import { ToolRegistry } from './tools/tool-registry';
import { ContextManagerService } from './services/context-manager.service';
import { PromptBuilderService } from './services/prompt-builder.service';
import { IntentClassifierService } from './services/intent-classifier.service';
import { StatisticsPipelineService } from './services/statistics-pipeline.service';
import { ComparisonPipelineService } from './services/comparison-pipeline.service';
import { ConversationService } from '../conversation/conversation.service';
import { DreamService } from '../dream/dream.service';
import { ContextRetrievalService } from '../memory/services/context-retrieval.service';
import { ConversationSummaryService } from '../memory/services/conversation-summary.service';
import { Dream } from '../dream/entities/dream.entity';
import { Conversation } from '../conversation/entities/conversation.entity';
import { AgentTool } from './interfaces/tool.interface';

async function collectEvents<T>(stream: AsyncIterable<T>): Promise<T[]> {
  const events: T[] = [];
  for await (const event of stream) {
    events.push(event);
  }
  return events;
}

function createDream(): Dream {
  return {
    id: 'dream-1',
    userId: 'user-1',
    title: '飞行',
    content: '我梦见自己在海上飞',
    emotionTags: ['好奇'],
    dreamDate: '2026-03-18',
    visibility: 'private',
    deletedAt: null,
    createdAt: new Date('2026-03-18T00:00:00Z'),
    updatedAt: new Date('2026-03-18T00:00:00Z'),
    conversations: [],
  } as unknown as Dream;
}

function createConversation(dream: Dream): Conversation {
  return {
    id: 'conv-1',
    dreamId: dream.id,
    dream,
    userId: 'user-1',
    title: '梦境解析 - 2026-03-18',
    deletedAt: null,
    createdAt: new Date('2026-03-18T00:00:00Z'),
    updatedAt: new Date('2026-03-18T00:00:00Z'),
    messages: [],
  } as unknown as Conversation;
}

describe('AgentService', () => {
  it('should execute tool calls and persist the same first-turn prompt sent to model', async () => {
    const aiService = {
      chat: jest
        .fn()
        .mockResolvedValueOnce({
          content: '',
          toolCalls: [
            {
              id: 'call-1',
              name: 'knowledge_search',
              arguments: '{"query":"水"}',
            },
          ],
          usage: {
            promptTokens: 10,
            completionTokens: 3,
            totalTokens: 13,
          },
        })
        .mockResolvedValueOnce({
          content: '最终回答内容',
          toolCalls: [],
          usage: {
            promptTokens: 20,
            completionTokens: 7,
            totalTokens: 27,
          },
        }),
    } as unknown as AiService;

    const tool: AgentTool = {
      name: 'knowledge_search',
      description: 'test tool',
      parameters: {},
      async execute() {
        return {
          content: '检索结果',
          summary: '找到 1 条相关知识片段',
        };
      },
      toDefinition() {
        return {
          type: 'function',
          function: {
            name: this.name,
            description: this.description,
            parameters: this.parameters,
          },
        };
      },
    };

    const toolRegistry = {
      toOpenAITools: jest.fn(() => []),
      getByName: jest.fn((name: string) =>
        name === 'knowledge_search' ? tool : undefined,
      ),
    } as unknown as ToolRegistry;

    const contextManager = {
      buildContext: jest.fn(),
    } as unknown as ContextManagerService;

    const promptBuilder = {
      buildInterpretationSystemPrompt: jest.fn(() => 'system prompt'),
      buildConversationSystemPrompt: jest.fn(() => 'conversation prompt'),
      buildDreamUserPrompt: jest.fn(() => 'dream prompt'),
    } as unknown as PromptBuilderService;

    const conversationService = {
      createUserMessage: jest.fn(async () => ({
        id: 'msg-user',
      })),
      createToolMessage: jest.fn(async () => ({
        id: 'msg-tool',
      })),
      createAssistantMessage: jest.fn(async () => ({
        id: 'msg-assistant',
      })),
      getMessages: jest.fn(async () => []),
      findToolMessages: jest.fn(async () => []),
    } as unknown as ConversationService;

    const dreamService = {
      updateSymbols: jest.fn(async () => undefined),
    } as unknown as DreamService;

    const contextRetrievalService = {
      retrieveForConversation: jest.fn(async () => ({
        profileContext: null,
        summaryContext: null,
        memoryContext: null,
        recentMessages: [],
      })),
    } as unknown as ContextRetrievalService;

    const conversationSummaryService = {
      refreshFromMessages: jest.fn(async () => undefined),
    } as unknown as ConversationSummaryService;

    const intentClassifier = {
      classify: jest.fn(),
    } as unknown as IntentClassifierService;

    const statisticsPipeline = {
      execute: jest.fn(),
    } as unknown as StatisticsPipelineService;

    const comparisonPipeline = {
      execute: jest.fn(),
    } as unknown as ComparisonPipelineService;

    const service = new AgentService(
      aiService,
      toolRegistry,
      contextManager,
      promptBuilder,
      conversationService,
      dreamService,
      contextRetrievalService,
      conversationSummaryService,
      intentClassifier,
      statisticsPipeline,
      comparisonPipeline,
    );

    const dream = createDream();
    const conversation = createConversation(dream);

    const events = await collectEvents(
      service.interpretDream(dream, conversation, null),
    );

    expect(events.some((event) => event.type === 'tool_call')).toBe(true);
    expect(events.some((event) => event.type === 'tool_result')).toBe(true);

    const tokenText = events
      .filter(
        (event): event is { type: 'token'; content: string } =>
          event.type === 'token',
      )
      .map((event) => event.content)
      .join('');
    expect(tokenText).toBe('最终回答内容');

    expect(events[events.length - 1]).toEqual({
      type: 'done',
      usage: {
        promptTokens: 30,
        completionTokens: 10,
        totalTokens: 40,
        toolCalls: 1,
      },
    });

    expect(
      (conversationService.createUserMessage as jest.Mock).mock.calls[0][1],
    ).toBe('dream prompt');
    expect(
      (conversationService.createToolMessage as jest.Mock).mock.calls.length,
    ).toBe(1);
    expect(
      (conversationService.createAssistantMessage as jest.Mock).mock.calls.length,
    ).toBe(1);
  });

  it('should downgrade invalid tool arguments into tool results instead of aborting the run', async () => {
    const aiService = {
      chat: jest
        .fn()
        .mockResolvedValueOnce({
          content: '',
          toolCalls: [
            {
              id: 'call-1',
              name: 'knowledge_search',
              arguments: '{invalid-json}',
            },
          ],
          usage: {
            promptTokens: 5,
            completionTokens: 2,
            totalTokens: 7,
          },
        })
        .mockResolvedValueOnce({
          content: '降级后的最终回答',
          toolCalls: [],
          usage: {
            promptTokens: 8,
            completionTokens: 4,
            totalTokens: 12,
          },
        }),
    } as unknown as AiService;

    const toolRegistry = {
      toOpenAITools: jest.fn(() => []),
      getByName: jest.fn(),
    } as unknown as ToolRegistry;

    const contextManager = {
      buildContext: jest.fn(),
    } as unknown as ContextManagerService;

    const promptBuilder = {
      buildInterpretationSystemPrompt: jest.fn(() => 'system prompt'),
      buildConversationSystemPrompt: jest.fn(() => 'conversation prompt'),
      buildDreamUserPrompt: jest.fn(() => 'dream prompt'),
    } as unknown as PromptBuilderService;

    const conversationService = {
      createUserMessage: jest.fn(async () => ({ id: 'msg-user' })),
      createToolMessage: jest.fn(async () => ({ id: 'msg-tool' })),
      createAssistantMessage: jest.fn(async () => ({ id: 'msg-assistant' })),
      getMessages: jest.fn(async () => []),
      findToolMessages: jest.fn(async () => []),
    } as unknown as ConversationService;

    const dreamService = {
      updateSymbols: jest.fn(async () => undefined),
    } as unknown as DreamService;

    const contextRetrievalService = {
      retrieveForConversation: jest.fn(async () => ({
        profileContext: null,
        summaryContext: null,
        memoryContext: null,
        recentMessages: [],
      })),
    } as unknown as ContextRetrievalService;

    const conversationSummaryService = {
      refreshFromMessages: jest.fn(async () => undefined),
    } as unknown as ConversationSummaryService;

    const intentClassifier = {
      classify: jest.fn(),
    } as unknown as IntentClassifierService;

    const statisticsPipeline = {
      execute: jest.fn(),
    } as unknown as StatisticsPipelineService;

    const comparisonPipeline = {
      execute: jest.fn(),
    } as unknown as ComparisonPipelineService;

    const service = new AgentService(
      aiService,
      toolRegistry,
      contextManager,
      promptBuilder,
      conversationService,
      dreamService,
      contextRetrievalService,
      conversationSummaryService,
      intentClassifier,
      statisticsPipeline,
      comparisonPipeline,
    );

    const dream = createDream();
    const conversation = createConversation(dream);

    const events = await collectEvents(
      service.interpretDream(dream, conversation, null),
    );

    expect(
      events.some(
        (event) =>
          event.type === 'tool_result' &&
          event.summary.includes('knowledge_search 调用失败'),
      ),
    ).toBe(true);

    const tokenText = events
      .filter(
        (event): event is { type: 'token'; content: string } =>
          event.type === 'token',
      )
      .map((event) => event.content)
      .join('');
    expect(tokenText).toBe('降级后的最终回答');

    expect(toolRegistry.getByName).not.toHaveBeenCalled();
    expect(
      (conversationService.createToolMessage as jest.Mock).mock.calls[0][0].content,
    ).toContain('工具 knowledge_search 调用失败');
    expect(events[events.length - 1]).toEqual({
      type: 'done',
      usage: {
        promptTokens: 13,
        completionTokens: 6,
        totalTokens: 19,
        toolCalls: 1,
      },
    });
  });
});





