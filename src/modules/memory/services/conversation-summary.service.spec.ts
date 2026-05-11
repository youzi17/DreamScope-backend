import { ConversationSummaryService } from './conversation-summary.service';

describe('ConversationSummaryService', () => {
  it('should build and persist an automatic summary from messages', async () => {
    const repository = {
      findOne: jest.fn(async () => null),
      create: jest.fn((input) => input),
      save: jest.fn(async (input) => ({
        id: 'summary-1',
        createdAt: new Date('2026-03-25T00:00:00Z'),
        updatedAt: new Date('2026-03-25T00:00:00Z'),
        ...input,
      })),
    };
    const contextCacheService = {
      invalidateByConversation: jest.fn(),
    };

    const service = new ConversationSummaryService(
      repository as never,
      contextCacheService as never,
    );

    const summary = await service.refreshFromMessages({
      conversationId: 'conv-1',
      userId: 'user-1',
      dreamId: 'dream-1',
      messages: [
        { role: 'user', content: '我最近一直在追问同一个溺水梦。' },
        {
          role: 'tool',
          content: '找到 3 条相关知识片段',
          toolName: 'knowledge_search',
        },
        {
          role: 'assistant',
          content: '你最近关注的核心是失控感和被吞没的体验。',
        },
      ],
      updatedBy: 'agent',
    });

    expect(summary.summaryText).toContain('最近用户关注');
    expect(summary.summaryText).toContain('最近系统回应');
    expect(summary.summaryText).toContain('knowledge_search');
    expect(summary.coveredMessageCount).toBe(3);
    expect(summary.version).toBe(1);
    expect(contextCacheService.invalidateByConversation).toHaveBeenCalledWith(
      'conv-1',
    );
  });
});
