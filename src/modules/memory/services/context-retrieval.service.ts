import { Injectable, Logger } from '@nestjs/common';
import { Message } from '../../conversation/entities/message.entity';
import { ConversationSummaryService } from './conversation-summary.service';
import { ProfileMemoryService } from './profile-memory.service';
import { CollectionMemoryService } from './collection-memory.service';
import { MediaMemoryService } from './media-memory.service';
import { QueryRouteResult, QueryRouterService } from './query-router.service';
import { ContextCacheService } from './context-cache.service';
import { MemoryMetricsService } from './memory-metrics.service';

export interface RetrievedContextBundle {
  profileContext: string | null;
  summaryContext: string | null;
  memoryContext: string | null;
  mediaContext: string | null;
  recentMessages: Message[];
  route: QueryRouteResult;
  cacheHit: boolean;
  retrievalLatencyMs: number;
  hitCounts: {
    memoryTextHits: number;
    memoryVectorHits: number;
    mediaTextHits: number;
    mediaVectorHits: number;
  };
  sourceIds: {
    memoryItemIds: string[];
    mediaItemIds: string[];
  };
  contextCharacters: number;
}

@Injectable()
export class ContextRetrievalService {
  private readonly logger = new Logger(ContextRetrievalService.name);

  constructor(
    private readonly profileMemoryService: ProfileMemoryService,
    private readonly conversationSummaryService: ConversationSummaryService,
    private readonly collectionMemoryService: CollectionMemoryService,
    private readonly mediaMemoryService: MediaMemoryService,
    private readonly queryRouterService: QueryRouterService,
    private readonly contextCacheService: ContextCacheService,
    private readonly memoryMetricsService: MemoryMetricsService,
  ) {}

  async retrieveForConversation(params: {
    userId: string;
    conversationId: string;
    query?: string;
    recentMessages: Message[];
    recordTrace?: boolean;
    useCache?: boolean;
  }): Promise<RetrievedContextBundle> {
    const startedAt = Date.now();
    const normalizedQuery = params.query ?? '';
    const route = this.queryRouterService.route(normalizedQuery);
    const recentMessagesSignature =
      this.contextCacheService.buildRecentMessagesSignature(params.recentMessages);
    const cacheKey = this.contextCacheService.buildKey({
      userId: params.userId,
      conversationId: params.conversationId,
      query: normalizedQuery,
      recentMessagesSignature,
    });
    const shouldUseCache = params.useCache ?? true;
    const shouldRecordTrace = params.recordTrace ?? true;
    let cached: Awaited<ReturnType<ContextCacheService['get']>> = null;
    if (shouldUseCache) {
      cached = await this.contextCacheService.get(cacheKey);
    }
    if (cached) {
      if (shouldRecordTrace) {
        await this.recordRetrievalTrace({
          userId: params.userId,
          conversationId: params.conversationId,
          query: normalizedQuery,
          route: cached.route,
          bundle: cached.bundle,
          cacheHit: true,
          retrievalLatencyMs: cached.retrievalLatencyMs,
          recentMessagesCount: params.recentMessages.length,
        });
      }
      return {
        ...cached.bundle,
        recentMessages: params.recentMessages,
        cacheHit: true,
      };
    }

    const includeProfile =
      route.labels.includes('profile_fact') ||
      route.labels.includes('semi_structured_memory');
    const includeSummary =
      route.labels.includes('session_context') ||
      Boolean(params.conversationId);
    const includeMemory = route.labels.includes('semi_structured_memory');
    const includeMedia = route.labels.includes('multimodal');

    const [profileContext, summary, memorySearchResult, mediaSearchResult] =
      await Promise.all([
        includeProfile
          ? this.profileMemoryService.buildProfileContext(params.userId)
          : Promise.resolve(null),
        includeSummary && params.conversationId
          ? this.conversationSummaryService.getByConversationId(
              params.conversationId,
            )
          : Promise.resolve(null),
        includeMemory
          ? this.collectionMemoryService.searchMemoryDetailed(
              params.userId,
              normalizedQuery,
              5,
            )
          : Promise.resolve({
              items: [],
              textHits: 0,
              vectorHits: 0,
            }),
        includeMedia
          ? this.mediaMemoryService.searchMediaMemoriesDetailed(
              params.userId,
              normalizedQuery,
              3,
            )
          : Promise.resolve({
              items: [],
              textHits: 0,
              vectorHits: 0,
            }),
      ]);

    const retrievalLatencyMs = Date.now() - startedAt;
    const bundle: RetrievedContextBundle = {
      profileContext,
      summaryContext: summary?.summaryText ?? null,
      memoryContext: this.buildMemoryContext(memorySearchResult.items),
      mediaContext: this.buildMediaContext(mediaSearchResult.items),
      recentMessages: params.recentMessages,
      route,
      cacheHit: false,
      retrievalLatencyMs,
      hitCounts: {
        memoryTextHits: memorySearchResult.textHits,
        memoryVectorHits: memorySearchResult.vectorHits,
        mediaTextHits: mediaSearchResult.textHits,
        mediaVectorHits: mediaSearchResult.vectorHits,
      },
      sourceIds: {
        memoryItemIds: memorySearchResult.items.map((item) => item.id),
        mediaItemIds: mediaSearchResult.items.map((item) => item.id),
      },
      contextCharacters: 0,
    };
    bundle.contextCharacters = this.calculateContextCharacters(bundle);

    if (shouldUseCache) {
      await this.contextCacheService.set(
        cacheKey,
        {
          bundle,
          route,
          retrievalLatencyMs,
        },
        {
          userId: params.userId,
          conversationId: params.conversationId,
        },
      );
    }

    if (shouldRecordTrace) {
      await this.recordRetrievalTrace({
        userId: params.userId,
        conversationId: params.conversationId,
        query: normalizedQuery,
        route,
        bundle,
        cacheHit: false,
        retrievalLatencyMs,
        recentMessagesCount: params.recentMessages.length,
      });
    }

    this.logger.debug(
      `上下文检索完成: userId=${params.userId}, conversationId=${params.conversationId ?? '-'}, query="${normalizedQuery.slice(0, 50)}", route=${route.labels.join(',')}, cacheHit=0, profile=${bundle.profileContext ? 1 : 0}, summary=${bundle.summaryContext ? 1 : 0}, memoryText=${bundle.hitCounts.memoryTextHits}, memoryVector=${bundle.hitCounts.memoryVectorHits}, mediaText=${bundle.hitCounts.mediaTextHits}, mediaVector=${bundle.hitCounts.mediaVectorHits}, memoryIds=${bundle.sourceIds.memoryItemIds.length}, mediaIds=${bundle.sourceIds.mediaItemIds.length}, recentMessages=${params.recentMessages.length}, latencyMs=${retrievalLatencyMs}`,
    );

    return bundle;
  }

  /**
   * 统一的 trace 记录方法，消除缓存命中/未命中两处的重复代码
   */
  private async recordRetrievalTrace(params: {
    userId: string;
    conversationId: string;
    query: string;
    route: QueryRouteResult;
    bundle: RetrievedContextBundle;
    cacheHit: boolean;
    retrievalLatencyMs: number;
    recentMessagesCount: number;
  }): Promise<void> {
    await this.memoryMetricsService.recordTrace({
      userId: params.userId,
      conversationId: params.conversationId,
      query: params.query,
      routeLabels: params.route.labels,
      routeReasons: params.route.reasons,
      cacheHit: params.cacheHit,
      retrievalLatencyMs: params.retrievalLatencyMs,
      profileHit: params.bundle.profileContext !== null,
      summaryHit: params.bundle.summaryContext !== null,
      memoryTextHits: params.bundle.hitCounts.memoryTextHits,
      memoryVectorHits: params.bundle.hitCounts.memoryVectorHits,
      mediaTextHits: params.bundle.hitCounts.mediaTextHits,
      mediaVectorHits: params.bundle.hitCounts.mediaVectorHits,
      recentMessagesCount: params.recentMessagesCount,
      memoryItemIds: params.bundle.sourceIds.memoryItemIds,
      mediaItemIds: params.bundle.sourceIds.mediaItemIds,
      knowledgeRagSuggested: params.route.labels.includes('knowledge_rag'),
      contextCharacters: params.bundle.contextCharacters,
    });
  }

  private buildMemoryContext(
    memoryItems: Awaited<ReturnType<CollectionMemoryService['getActiveItems']>>,
  ): string | null {
    if (memoryItems.length === 0) {
      return null;
    }

    return memoryItems
      .map((item, index) => {
        const title = item.title ? ` - ${item.title}` : '';
        return `[${index + 1}] ${item.memoryType}${title}\n${item.content}`;
      })
      .join('\n\n');
  }

  private buildMediaContext(
    mediaItems: Awaited<ReturnType<MediaMemoryService['searchMediaMemories']>>,
  ): string | null {
    if (mediaItems.length === 0) {
      return null;
    }

    return mediaItems
      .map((item, index) => {
        const lines = [
          `[${index + 1}] ${item.mediaType} - ${item.ossUrl}`,
          item.caption ? `内容描述：${item.caption}` : null,
          item.relationText ? `关联说明：${item.relationText}` : null,
          item.ocrText ? `OCR：${item.ocrText}` : null,
        ].filter((line): line is string => line !== null);
        return lines.join('\n');
      })
      .join('\n\n');
  }

  private calculateContextCharacters(bundle: {
    profileContext: string | null;
    summaryContext: string | null;
    memoryContext: string | null;
    mediaContext: string | null;
  }): number {
    return [
      bundle.profileContext,
      bundle.summaryContext,
      bundle.memoryContext,
      bundle.mediaContext,
    ]
      .filter((item): item is string => item !== null)
      .reduce((sum, item) => sum + item.length, 0);
  }
}
