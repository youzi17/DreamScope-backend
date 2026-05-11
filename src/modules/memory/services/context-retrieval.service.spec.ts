import { ContextRetrievalService } from './context-retrieval.service';

describe('ContextRetrievalService', () => {
  it('should aggregate profile, summary, memory, and media contexts', async () => {
    const profileMemoryService = {
      buildProfileContext: jest.fn(async () => '用户年龄：27'),
    };
    const conversationSummaryService = {
      getByConversationId: jest.fn(async () => ({
        summaryText: '用户最近一直追问同一个溺水梦。',
      })),
    };
    const queryRouterService = {
      route: jest.fn(() => ({
        labels: ['semi_structured_memory', 'multimodal'],
        reasons: ['test'],
      })),
    };
    const contextCacheService = {
      buildKey: jest.fn(() => 'cache-key'),
      buildRecentMessagesSignature: jest.fn(() => 'sig'),
      get: jest.fn(() => null),
      set: jest.fn(),
    };
    const memoryMetricsService = {
      recordTrace: jest.fn(async () => undefined),
    };
    const collectionMemoryService = {
      searchMemoryDetailed: jest.fn(async () => ({
        items: [
          {
            id: 'memory-1',
            title: '偏好简洁回答',
            memoryType: 'preference',
            content: '用户更喜欢简洁直接的解释。',
          },
        ],
        textHits: 1,
        vectorHits: 0,
      })),
      getActiveItems: jest.fn(),
    };
    const mediaMemoryService = {
      searchMediaMemoriesDetailed: jest.fn(async () => ({
        items: [
          {
            id: 'media-1',
            mediaType: 'image',
            ossUrl: 'https://oss.example.com/demo.png',
            caption: '一张夜晚海面的图片',
            relationText: '用户说这张图会让他想到溺水梦',
            ocrText: null,
          },
        ],
        textHits: 1,
        vectorHits: 0,
      })),
    };

    const service = new ContextRetrievalService(
      profileMemoryService as never,
      conversationSummaryService as never,
      collectionMemoryService as never,
      mediaMemoryService as never,
      queryRouterService as never,
      contextCacheService as never,
      memoryMetricsService as never,
    );

    const result = await service.retrieveForConversation({
      userId: 'user-1',
      conversationId: 'conv-1',
      query: '你还记得那张图吗',
      recentMessages: [],
    });

    expect(result.profileContext).toBe('用户年龄：27');
    expect(result.summaryContext).toContain('溺水梦');
    expect(result.memoryContext).toContain('偏好简洁回答');
    expect(result.mediaContext).toContain('一张夜晚海面的图片');
    expect(result.mediaContext).toContain('想到溺水梦');
    expect(result.route.labels).toContain('multimodal');
    expect(result.cacheHit).toBe(false);
    expect(result.hitCounts.memoryTextHits).toBe(1);
    expect(result.hitCounts.mediaTextHits).toBe(1);
    expect(result.sourceIds.memoryItemIds).toEqual(['memory-1']);
    expect(result.sourceIds.mediaItemIds).toEqual(['media-1']);
    expect(result.contextCharacters).toBeGreaterThan(0);
  });
});
