import { ContextCacheService } from './context-cache.service';

describe('ContextCacheService', () => {
  it('should create different cache keys for different recent message content', () => {
    const service = new ContextCacheService();

    const signatureA = service.buildRecentMessagesSignature([
      {
        id: 'message-1',
        role: 'user',
        content: '第一条消息',
      },
    ]);
    const signatureB = service.buildRecentMessagesSignature([
      {
        id: 'message-1',
        role: 'user',
        content: '已经被修改的第一条消息',
      },
    ]);

    expect(signatureA).not.toBe(signatureB);
  });

  it('should invalidate entries by conversation', async () => {
    const service = new ContextCacheService();
    const bundle = {
      profileContext: null,
      summaryContext: null,
      memoryContext: null,
      mediaContext: null,
      recentMessages: [],
      route: {
        labels: ['session_context'],
        reasons: ['test'],
      },
      cacheHit: false,
      retrievalLatencyMs: 10,
      hitCounts: {
        memoryTextHits: 0,
        memoryVectorHits: 0,
        mediaTextHits: 0,
        mediaVectorHits: 0,
      },
      sourceIds: {
        memoryItemIds: [],
        mediaItemIds: [],
      },
      contextCharacters: 0,
    };

    await service.set(
      'key-1',
      {
        bundle,
        route: bundle.route,
        retrievalLatencyMs: 10,
      },
      {
        userId: 'user-1',
        conversationId: 'conversation-1',
      },
    );

    const cleared = await service.invalidateByConversation('conversation-1');

    expect(cleared).toBe(1);
    await expect(service.get('key-1')).resolves.toBeNull();
  });
});
