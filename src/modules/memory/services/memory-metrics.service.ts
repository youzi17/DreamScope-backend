import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MoreThanOrEqual, Repository } from 'typeorm';
import { ContextRetrievalTrace } from '../entities/context-retrieval-trace.entity';

interface RecordTraceParams {
  userId: string;
  conversationId?: string;
  query: string;
  routeLabels: string[];
  routeReasons: string[];
  cacheHit: boolean;
  retrievalLatencyMs: number;
  profileHit: boolean;
  summaryHit: boolean;
  memoryTextHits: number;
  memoryVectorHits: number;
  mediaTextHits: number;
  mediaVectorHits: number;
  recentMessagesCount: number;
  memoryItemIds: string[];
  mediaItemIds: string[];
  knowledgeRagSuggested: boolean;
  contextCharacters: number;
}

@Injectable()
export class MemoryMetricsService {
  constructor(
    @InjectRepository(ContextRetrievalTrace)
    private readonly traceRepository: Repository<ContextRetrievalTrace>,
  ) {}

  async recordTrace(params: RecordTraceParams): Promise<ContextRetrievalTrace> {
    const entity = this.traceRepository.create({
      userId: params.userId,
      conversationId: params.conversationId ?? null,
      query: params.query.slice(0, 1000),
      routeLabels: params.routeLabels,
      routeReasons: params.routeReasons,
      cacheHit: params.cacheHit,
      retrievalLatencyMs: params.retrievalLatencyMs,
      profileHit: params.profileHit,
      summaryHit: params.summaryHit,
      memoryTextHits: params.memoryTextHits,
      memoryVectorHits: params.memoryVectorHits,
      mediaTextHits: params.mediaTextHits,
      mediaVectorHits: params.mediaVectorHits,
      recentMessagesCount: params.recentMessagesCount,
      memoryItemIds: params.memoryItemIds,
      mediaItemIds: params.mediaItemIds,
      knowledgeRagSuggested: params.knowledgeRagSuggested,
      contextCharacters: params.contextCharacters,
    });

    return this.traceRepository.save(entity);
  }

  async getSummary(userId: string, days = 7) {
    const fromDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const items = await this.traceRepository.find({
      where: {
        userId,
        createdAt: MoreThanOrEqual(fromDate),
      },
      order: { createdAt: 'DESC' },
      take: 500,
    });

    const total = items.length;
    const safeAvg = (sum: number) => (total > 0 ? sum / total : 0);

    return {
      totalRequests: total,
      cacheHitRate: total > 0 ? items.filter((item) => item.cacheHit).length / total : 0,
      avgRetrievalLatencyMs: safeAvg(
        items.reduce((sum, item) => sum + item.retrievalLatencyMs, 0),
      ),
      avgContextCharacters: safeAvg(
        items.reduce((sum, item) => sum + item.contextCharacters, 0),
      ),
      profileHitRate: total > 0 ? items.filter((item) => item.profileHit).length / total : 0,
      summaryHitRate: total > 0 ? items.filter((item) => item.summaryHit).length / total : 0,
      knowledgeRagSuggestionRate:
        total > 0
          ? items.filter((item) => item.knowledgeRagSuggested).length / total
          : 0,
      avgMemoryHits: safeAvg(
        items.reduce(
          (sum, item) => sum + item.memoryTextHits + item.memoryVectorHits,
          0,
        ),
      ),
      avgMediaHits: safeAvg(
        items.reduce(
          (sum, item) => sum + item.mediaTextHits + item.mediaVectorHits,
          0,
        ),
      ),
      routeBreakdown: this.countRoutes(items),
      fromDate,
    };
  }

  async getRecent(
    userId: string,
    params?: {
      limit?: number;
      days?: number;
      cacheHit?: boolean;
      routeLabel?: string;
      conversationId?: string;
    },
  ): Promise<ContextRetrievalTrace[]> {
    const qb = this.traceRepository
      .createQueryBuilder('trace')
      .where('trace.userId = :userId', { userId })
      .orderBy('trace.createdAt', 'DESC')
      .limit(params?.limit ?? 20);

    if (params?.days) {
      const fromDate = new Date(Date.now() - params.days * 24 * 60 * 60 * 1000);
      qb.andWhere('trace.createdAt >= :fromDate', { fromDate });
    }
    if (params?.cacheHit !== undefined) {
      qb.andWhere('trace.cacheHit = :cacheHit', { cacheHit: params.cacheHit });
    }
    if (params?.routeLabel) {
      qb.andWhere('trace.routeLabels ? :routeLabel', {
        routeLabel: params.routeLabel,
      });
    }
    if (params?.conversationId) {
      qb.andWhere('trace.conversationId = :conversationId', {
        conversationId: params.conversationId,
      });
    }

    return qb.getMany();
  }

  private countRoutes(items: ContextRetrievalTrace[]): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const item of items) {
      for (const label of item.routeLabels) {
        counts[label] = (counts[label] ?? 0) + 1;
      }
    }
    return counts;
  }
}
