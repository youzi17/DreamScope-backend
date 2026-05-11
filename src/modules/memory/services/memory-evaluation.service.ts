import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConversationService } from '../../conversation/conversation.service';
import { CreateMemoryEvaluationDatasetDto } from '../dto/create-memory-evaluation-dataset.dto';
import { RunMemoryEvaluationDto } from '../dto/run-memory-evaluation.dto';
import { MemoryEvaluationDataset } from '../entities/memory-evaluation-dataset.entity';
import { MemoryEvaluationRun } from '../entities/memory-evaluation-run.entity';
import {
  ContextRetrievalService,
  RetrievedContextBundle,
} from './context-retrieval.service';
import type { MemoryRouteLabel } from './query-router.service';

interface MemoryEvaluationDatasetItem {
  label?: string;
  query: string;
  conversationId?: string;
  expectedRouteLabels?: MemoryRouteLabel[];
  expectedMemoryIds?: string[];
  expectedMediaIds?: string[];
  expectedProfileHit?: boolean;
  expectedSummaryHit?: boolean;
  referenceAnswer?: string;
  candidateAnswer?: string;
  answerMustInclude?: string[];
}

interface MemoryEvaluationItemResult {
  label: string | null;
  query: string;
  conversationId: string | null;
  routeLabels: string[];
  routeReasons: string[];
  cacheHit: boolean;
  retrievalLatencyMs: number;
  sourceIds: {
    memoryItemIds: string[];
    mediaItemIds: string[];
  };
  contextPrecision: number;
  contextRecall: number;
  routePrecision: number | null;
  routeRecall: number | null;
  profileHitScore: number | null;
  summaryHitScore: number | null;
  answerMustIncludeCoverage: number | null;
  faithfulness: number | null;
  answerRelevancy: number | null;
  expectedRelevantCount: number;
  retrievedCount: number;
}

@Injectable()
export class MemoryEvaluationService {
  constructor(
    @InjectRepository(MemoryEvaluationDataset)
    private readonly datasetRepository: Repository<MemoryEvaluationDataset>,
    @InjectRepository(MemoryEvaluationRun)
    private readonly runRepository: Repository<MemoryEvaluationRun>,
    private readonly contextRetrievalService: ContextRetrievalService,
    private readonly conversationService: ConversationService,
  ) {}

  async createDataset(
    userId: string,
    dto: CreateMemoryEvaluationDatasetDto,
  ): Promise<MemoryEvaluationDataset> {
    const entity = this.datasetRepository.create({
      userId,
      name: dto.name,
      description: dto.description ?? null,
      itemsJson: dto.items.map((item) => ({ ...item })),
      latestRunAt: null,
    });

    return this.datasetRepository.save(entity);
  }

  async listDatasets(userId: string): Promise<MemoryEvaluationDataset[]> {
    return this.datasetRepository.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
    });
  }

  async getDataset(userId: string, id: string): Promise<MemoryEvaluationDataset> {
    const dataset = await this.datasetRepository.findOne({
      where: { id, userId },
    });
    if (!dataset) {
      throw new NotFoundException('评测数据集不存在');
    }
    return dataset;
  }

  async listRuns(userId: string, limit = 20): Promise<MemoryEvaluationRun[]> {
    return this.runRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async getRun(userId: string, id: string): Promise<MemoryEvaluationRun> {
    const run = await this.runRepository.findOne({
      where: { id, userId },
    });
    if (!run) {
      throw new NotFoundException('评测运行不存在');
    }
    return run;
  }

  async runDataset(
    userId: string,
    dto: RunMemoryEvaluationDto,
  ): Promise<MemoryEvaluationRun> {
    const dataset = await this.getDataset(userId, dto.datasetId);
    const items = (dataset.itemsJson as unknown as MemoryEvaluationDatasetItem[]).slice(
      0,
      dto.limitItems ?? undefined,
    );

    const itemResults: MemoryEvaluationItemResult[] = [];
    for (const item of items) {
      const recentMessages = await this.loadRecentMessages(
        userId,
        item.conversationId,
      );
      const bundle = await this.contextRetrievalService.retrieveForConversation({
        userId,
        conversationId: item.conversationId ?? '',
        query: item.query,
        recentMessages,
        recordTrace: false,
        useCache: dto.useCache ?? false,
      });
      itemResults.push(this.evaluateItem(item, bundle));
    }

    const summary = this.buildSummary(itemResults);
    const run = this.runRepository.create({
      userId,
      datasetId: dataset.id,
      name: dto.name ?? dataset.name,
      status: 'completed',
      itemCount: itemResults.length,
      avgContextPrecision: summary.avgContextPrecision.toFixed(4),
      avgContextRecall: summary.avgContextRecall.toFixed(4),
      avgFaithfulness: summary.avgFaithfulness.toFixed(4),
      avgAnswerRelevancy: summary.avgAnswerRelevancy.toFixed(4),
      summaryJson: summary,
      resultJson: {
        datasetName: dataset.name,
        items: itemResults,
      },
      configJson: {
        useCache: dto.useCache ?? false,
        limitItems: dto.limitItems ?? null,
      },
    });

    dataset.latestRunAt = new Date();
    await this.datasetRepository.save(dataset);
    return this.runRepository.save(run);
  }

  private async loadRecentMessages(userId: string, conversationId?: string) {
    if (!conversationId) {
      return [];
    }

    await this.conversationService.findOwnedConversation(conversationId, userId);
    return this.conversationService.getMessages(conversationId, userId);
  }

  private evaluateItem(
    item: MemoryEvaluationDatasetItem,
    bundle: RetrievedContextBundle,
  ): MemoryEvaluationItemResult {
    const expectedMemoryIds = new Set(item.expectedMemoryIds ?? []);
    const expectedMediaIds = new Set(item.expectedMediaIds ?? []);
    const expectedRelevantCount = expectedMemoryIds.size + expectedMediaIds.size;
    const retrievedCount =
      bundle.sourceIds.memoryItemIds.length + bundle.sourceIds.mediaItemIds.length;
    const relevantRetrievedCount =
      bundle.sourceIds.memoryItemIds.filter((id) => expectedMemoryIds.has(id))
        .length +
      bundle.sourceIds.mediaItemIds.filter((id) => expectedMediaIds.has(id)).length;

    const contextPrecision =
      retrievedCount > 0
        ? relevantRetrievedCount / retrievedCount
        : expectedRelevantCount === 0
          ? 1
          : 0;
    const contextRecall =
      expectedRelevantCount > 0
        ? relevantRetrievedCount / expectedRelevantCount
        : 1;

    const routePrecisionRecall = this.computePrecisionRecall(
      item.expectedRouteLabels ?? [],
      bundle.route.labels,
    );
    const answerText = item.candidateAnswer?.trim() || null;
    const answerMustIncludeCoverage = this.computeRequiredKeywordCoverage(
      answerText,
      item.answerMustInclude ?? [],
    );
    const combinedContext = [
      bundle.profileContext,
      bundle.summaryContext,
      bundle.memoryContext,
      bundle.mediaContext,
    ]
      .filter((value): value is string => Boolean(value))
      .join('\n\n');

    return {
      label: item.label ?? null,
      query: item.query,
      conversationId: item.conversationId ?? null,
      routeLabels: bundle.route.labels,
      routeReasons: bundle.route.reasons,
      cacheHit: bundle.cacheHit,
      retrievalLatencyMs: bundle.retrievalLatencyMs,
      sourceIds: bundle.sourceIds,
      contextPrecision,
      contextRecall,
      routePrecision: routePrecisionRecall.precision,
      routeRecall: routePrecisionRecall.recall,
      profileHitScore:
        item.expectedProfileHit === undefined
          ? null
          : Number((bundle.profileContext !== null) === item.expectedProfileHit),
      summaryHitScore:
        item.expectedSummaryHit === undefined
          ? null
          : Number((bundle.summaryContext !== null) === item.expectedSummaryHit),
      answerMustIncludeCoverage,
      faithfulness: answerText
        ? this.computeFaithfulnessProxy(answerText, combinedContext)
        : null,
      answerRelevancy: answerText
        ? this.computeAnswerRelevancy(
            item.query,
            answerText,
            item.referenceAnswer ?? null,
          )
        : null,
      expectedRelevantCount,
      retrievedCount,
    };
  }

  private buildSummary(itemResults: MemoryEvaluationItemResult[]) {
    return {
      itemCount: itemResults.length,
      avgContextPrecision: this.average(
        itemResults.map((item) => item.contextPrecision),
      ),
      avgContextRecall: this.average(itemResults.map((item) => item.contextRecall)),
      avgFaithfulness: this.averageNullable(
        itemResults.map((item) => item.faithfulness),
      ),
      avgAnswerRelevancy: this.averageNullable(
        itemResults.map((item) => item.answerRelevancy),
      ),
      avgRoutePrecision: this.averageNullable(
        itemResults.map((item) => item.routePrecision),
      ),
      avgRouteRecall: this.averageNullable(
        itemResults.map((item) => item.routeRecall),
      ),
      avgProfileHitScore: this.averageNullable(
        itemResults.map((item) => item.profileHitScore),
      ),
      avgSummaryHitScore: this.averageNullable(
        itemResults.map((item) => item.summaryHitScore),
      ),
      avgAnswerMustIncludeCoverage: this.averageNullable(
        itemResults.map((item) => item.answerMustIncludeCoverage),
      ),
      avgRetrievalLatencyMs: this.average(
        itemResults.map((item) => item.retrievalLatencyMs),
      ),
      cacheHitRate: this.average(
        itemResults.map((item) => Number(item.cacheHit)),
      ),
      knowledgeRagSuggestionRate: this.average(
        itemResults.map((item) =>
          Number(item.routeLabels.includes('knowledge_rag')),
        ),
      ),
    };
  }

  private computePrecisionRecall(
    expected: string[],
    actual: string[],
  ): { precision: number | null; recall: number | null } {
    if (expected.length === 0) {
      return { precision: null, recall: null };
    }

    const expectedSet = new Set(expected);
    const actualSet = new Set(actual);
    const intersectionCount = [...actualSet].filter((item) =>
      expectedSet.has(item),
    ).length;

    return {
      precision:
        actualSet.size > 0 ? intersectionCount / actualSet.size : 0,
      recall: expectedSet.size > 0 ? intersectionCount / expectedSet.size : 0,
    };
  }

  private computeRequiredKeywordCoverage(
    answerText: string | null,
    keywords: string[],
  ): number | null {
    if (!answerText || keywords.length === 0) {
      return null;
    }

    const normalized = answerText.toLowerCase();
    const matchedCount = keywords.filter((keyword) =>
      normalized.includes(keyword.toLowerCase()),
    ).length;
    return matchedCount / keywords.length;
  }

  private computeFaithfulnessProxy(
    answerText: string,
    contextText: string,
  ): number {
    if (contextText.trim().length === 0) {
      return 0;
    }

    const contextSegments = this.splitSegments(contextText);
    const answerSegments = this.splitSegments(answerText);
    if (answerSegments.length === 0 || contextSegments.length === 0) {
      return 0;
    }

    const scores = answerSegments.map((segment) =>
      Math.max(
        ...contextSegments.map((contextSegment) =>
          this.computeTokenSimilarity(segment, contextSegment),
        ),
      ),
    );

    return this.average(scores);
  }

  private computeAnswerRelevancy(
    query: string,
    answerText: string,
    referenceAnswer: string | null,
  ): number {
    const queryScore = this.computeTokenSimilarity(query, answerText);
    if (!referenceAnswer) {
      return queryScore;
    }

    const referenceScore = this.computeTokenSimilarity(referenceAnswer, answerText);
    return (queryScore + referenceScore) / 2;
  }

  private computeTokenSimilarity(left: string, right: string): number {
    const leftTokens = new Set(this.extractTokens(left));
    const rightTokens = new Set(this.extractTokens(right));
    if (leftTokens.size === 0 || rightTokens.size === 0) {
      return 0;
    }

    let intersectionCount = 0;
    for (const token of leftTokens) {
      if (rightTokens.has(token)) {
        intersectionCount += 1;
      }
    }

    return intersectionCount / new Set([...leftTokens, ...rightTokens]).size;
  }

  private extractTokens(text: string): string[] {
    const normalized = text.toLowerCase().replace(/\s+/g, ' ').trim();
    const englishTokens = normalized.match(/[a-z0-9]{2,}/g) ?? [];
    const chineseChars = normalized.replace(/[^\u4e00-\u9fff]/g, '');
    const chineseBigrams: string[] = [];
    for (let index = 0; index < chineseChars.length - 1; index += 1) {
      chineseBigrams.push(chineseChars.slice(index, index + 2));
    }

    const stopwords = new Set([
      '的是',
      '了',
      '和',
      '呢',
      '吗',
      '啊',
      '一个',
      '这个',
      '那个',
      '我们',
      '你们',
      '他们',
      'the',
      'and',
      'for',
      'that',
      'this',
      'with',
    ]);

    return [...englishTokens, ...chineseBigrams].filter(
      (token) => token.length > 0 && !stopwords.has(token),
    );
  }

  private splitSegments(text: string): string[] {
    return text
      .split(/[\n。！？!?]/)
      .map((segment) => segment.trim())
      .filter((segment) => segment.length > 0);
  }

  private average(values: number[]): number {
    if (values.length === 0) {
      return 0;
    }
    return values.reduce((sum, value) => sum + value, 0) / values.length;
  }

  private averageNullable(values: Array<number | null>): number {
    const filtered = values.filter((value): value is number => value !== null);
    return this.average(filtered);
  }
}
