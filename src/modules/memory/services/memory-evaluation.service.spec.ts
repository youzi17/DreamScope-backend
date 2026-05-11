import { MemoryEvaluationService } from './memory-evaluation.service';

describe('MemoryEvaluationService', () => {
  it('should run evaluation dataset and compute retrieval metrics', async () => {
    const datasetRepository = {
      findOne: jest.fn(async () => ({
        id: 'dataset-1',
        userId: 'user-1',
        name: '回归集',
        itemsJson: [
          {
            label: '偏好召回',
            query: '你还记得我的偏好吗？',
            expectedRouteLabels: ['semi_structured_memory'],
            expectedMemoryIds: ['memory-1'],
            candidateAnswer: '你更喜欢简洁直接的解释。',
            referenceAnswer: '你更喜欢简洁直接的解释。',
          },
        ],
      })),
      save: jest.fn(async (entity) => entity),
      create: jest.fn((entity) => entity),
      find: jest.fn(async () => []),
    };
    const runRepository = {
      create: jest.fn((entity) => entity),
      save: jest.fn(async (entity) => ({
        id: 'run-1',
        createdAt: new Date('2026-03-25T00:00:00Z'),
        updatedAt: new Date('2026-03-25T00:00:00Z'),
        ...entity,
      })),
      find: jest.fn(async () => []),
      findOne: jest.fn(async () => null),
    };
    const contextRetrievalService = {
      retrieveForConversation: jest.fn(async () => ({
        profileContext: null,
        summaryContext: null,
        memoryContext: '用户更喜欢简洁直接的解释。',
        mediaContext: null,
        recentMessages: [],
        route: {
          labels: ['semi_structured_memory'],
          reasons: ['test'],
        },
        cacheHit: false,
        retrievalLatencyMs: 12,
        hitCounts: {
          memoryTextHits: 1,
          memoryVectorHits: 0,
          mediaTextHits: 0,
          mediaVectorHits: 0,
        },
        sourceIds: {
          memoryItemIds: ['memory-1'],
          mediaItemIds: [],
        },
        contextCharacters: 14,
      })),
    };
    const conversationService = {
      findOwnedConversation: jest.fn(),
      getMessages: jest.fn(async () => []),
    };

    const service = new MemoryEvaluationService(
      datasetRepository as never,
      runRepository as never,
      contextRetrievalService as never,
      conversationService as never,
    );

    const result = await service.runDataset('user-1', {
      datasetId: 'dataset-1',
      useCache: false,
    });

    expect(result.itemCount).toBe(1);
    expect(Number(result.avgContextPrecision)).toBe(1);
    expect(Number(result.avgContextRecall)).toBe(1);
    expect(Number(result.avgAnswerRelevancy)).toBeGreaterThan(0);
    expect(Number(result.avgFaithfulness)).toBeGreaterThan(0);
  });
});
