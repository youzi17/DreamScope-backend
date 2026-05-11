import { Injectable, Logger } from '@nestjs/common';
import { AiService } from '../../ai/ai.service';
import { ConversationService } from '../../conversation/conversation.service';
import { StatisticsService } from '../../search/services/statistics.service';
import { PromptBuilderService } from './prompt-builder.service';
import type { AgentEventDto, AgentUsageDto } from '../dto/agent-event.dto';
import type { StatisticsQueryParams } from '../dto/intent-classification.dto';
import type { EmotionTrendItem, SymbolRankItem, OverviewStatistics } from '../../search/dto/statistics.dto';

/**
 * 时间范围映射规则
 *
 * 将自然语言时间描述映射为 StatisticsService 的查询参数。
 * 为什么用正则而非 LLM？
 * - 时间表达模式有限，正则足够覆盖
 * - 避免额外一次 LLM 调用的延迟和成本
 */
interface TimeRangeMapping {
  pattern: RegExp;
  period: 'week' | 'month';
  count: number;
}

const TIME_RANGE_MAPPINGS: TimeRangeMapping[] = [
  { pattern: /上周|这周|本周/, period: 'week', count: 1 },
  { pattern: /最近两周|近两周/, period: 'week', count: 2 },
  { pattern: /最近一个月|上个月|这个月|本月/, period: 'month', count: 1 },
  { pattern: /最近两个月|近两个月/, period: 'month', count: 2 },
  { pattern: /最近三个月|近三个月/, period: 'month', count: 3 },
  { pattern: /最近半年|近半年/, period: 'month', count: 6 },
];

/** 默认时间范围：最近 3 个月 */
const DEFAULT_TIME_RANGE = { period: 'month' as const, count: 3 };

/**
 * 统计查询 Pipeline
 *
 * 固定流程：查询数据库 → LLM 自然语言总结。
 * 不需要 Agent ReAct 循环，因为统计查询是单步操作。
 *
 * 复用 AgentEventDto 事件格式，前端零改动。
 */
@Injectable()
export class StatisticsPipelineService {
  private readonly logger = new Logger(StatisticsPipelineService.name);

  constructor(
    private readonly aiService: AiService,
    private readonly statisticsService: StatisticsService,
    private readonly conversationService: ConversationService,
    private readonly promptBuilder: PromptBuilderService,
  ) {}

  /**
   * 执行统计查询 Pipeline
   *
   * @param userId - 当前用户 ID
   * @param conversationId - 当前对话 ID（用于持久化回复）
   * @param userQuestion - 用户原始问题
   * @param params - 意图分类器提取的统计参数
   */
  async *execute(
    userId: string,
    conversationId: string,
    userQuestion: string,
    params: StatisticsQueryParams,
  ): AsyncIterable<AgentEventDto> {
    const usage = this.createEmptyUsage();

    yield { type: 'thinking', content: '正在查询统计数据...' };

    // 1. 查询数据库
    const rawData = await this.queryStatistics(userId, params);

    yield {
      type: 'tool_result',
      name: 'statistics_query',
      summary: `统计数据查询完成（${params.queryType}）`,
    };

    // 2. LLM 自然语言总结
    yield { type: 'thinking', content: '正在生成数据分析总结...' };

    const messages = this.promptBuilder.buildStatisticsSummaryMessages(
      userQuestion,
      rawData,
    );
    const response = await this.aiService.chat(messages, {
      temperature: 0.3,
      maxTokens: 1024,
    });

    usage.promptTokens += response.usage.promptTokens;
    usage.completionTokens += response.usage.completionTokens;
    usage.totalTokens += response.usage.totalTokens;

    const finalContent = response.content.trim();

    // 3. 持久化 assistant 消息
    await this.conversationService.createAssistantMessage(
      conversationId,
      finalContent,
      response.usage.completionTokens,
    );

    // 4. 模拟流式输出
    for (const chunk of this.chunkText(finalContent)) {
      yield { type: 'token', content: chunk };
    }

    yield { type: 'done', usage };
  }

  /**
   * 根据查询类型调用对应的 StatisticsService 方法
   *
   * 返回格式化的字符串，供 LLM 总结用
   */
  private async queryStatistics(
    userId: string,
    params: StatisticsQueryParams,
  ): Promise<string> {
    const { period, count } = this.parseTimeRange(params.timeRange);

    switch (params.queryType) {
      case 'emotion_trend': {
        const data = await this.statisticsService.getEmotionTrend(userId, {
          period,
          count,
        });
        return this.formatEmotionTrend(data);
      }

      case 'symbol_rank': {
        const data = await this.statisticsService.getSymbolRank(userId, {
          limit: params.limit,
        });
        return this.formatSymbolRank(data);
      }

      case 'overview':
      case 'dream_count': {
        const data = await this.statisticsService.getOverview(userId);
        return this.formatOverview(data);
      }

      default: {
        this.logger.warn(`未知统计查询类型: ${String(params.queryType)}，降级为概览`);
        const data = await this.statisticsService.getOverview(userId);
        return this.formatOverview(data);
      }
    }
  }

  /** 解析自然语言时间范围 */
  private parseTimeRange(timeRange: string): { period: 'week' | 'month'; count: number } {
    for (const mapping of TIME_RANGE_MAPPINGS) {
      if (mapping.pattern.test(timeRange)) {
        return { period: mapping.period, count: mapping.count };
      }
    }
    return DEFAULT_TIME_RANGE;
  }

  private formatEmotionTrend(data: EmotionTrendItem[]): string {
    if (data.length === 0) return '暂无情绪趋势数据。';
    return data
      .map((item) => `${item.date} | ${item.emotion}: ${item.count}次`)
      .join('\n');
  }

  private formatSymbolRank(data: SymbolRankItem[]): string {
    if (data.length === 0) return '暂无象征排行数据。';
    return data
      .map((item, i) => `${i + 1}. ${item.symbol}: ${item.count}次`)
      .join('\n');
  }

  private formatOverview(data: OverviewStatistics): string {
    return [
      `总梦境数: ${data.totalDreams}`,
      `总解析对话数: ${data.totalInterpretations}`,
      `连续记录天数: ${data.streakDays}`,
      `本月记录数: ${data.thisMonthDreams}`,
    ].join('\n');
  }

  private createEmptyUsage(): AgentUsageDto {
    return { promptTokens: 0, completionTokens: 0, totalTokens: 0, toolCalls: 0 };
  }

  /** 将文本分块，模拟流式输出（与 AgentService.chunkText 保持一致） */
  private chunkText(content: string): string[] {
    const chunks: string[] = [];
    for (let index = 0; index < content.length; index += 24) {
      chunks.push(content.slice(index, index + 24));
    }
    return chunks;
  }
}
