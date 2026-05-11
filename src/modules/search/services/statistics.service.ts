import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Dream } from '../../dream/entities/dream.entity';
import { Conversation } from '../../conversation/entities/conversation.entity';
import type {
  EmotionTrendQueryDto,
  EmotionTrendItem,
  SymbolRankQueryDto,
  SymbolRankItem,
  OverviewStatistics,
} from '../dto/statistics.dto';

/**
 * 统计聚合服务
 *
 * 三个维度的统计，全部用 SQL 聚合实现：
 * 1. 情绪趋势：unnest(emotion_tags) + date_trunc + GROUP BY
 * 2. 象征频次：unnest(symbols) + GROUP BY
 * 3. 解析概览：COUNT on dreams + conversations
 *
 * 为什么在数据库层聚合？
 * - 避免将大量原始数据传输到应用层
 * - PostgreSQL 的 unnest、date_trunc 天然适合这类统计
 */
@Injectable()
export class StatisticsService {
  private readonly logger = new Logger(StatisticsService.name);

  constructor(
    @InjectRepository(Dream)
    private readonly dreamRepo: Repository<Dream>,
    @InjectRepository(Conversation)
    private readonly conversationRepo: Repository<Conversation>,
  ) {}

  /**
   * 情绪趋势统计
   *
   * 按时间粒度（周/月）统计各情绪标签出现次数。
   * SQL：unnest(emotion_tags) 展开数组 → date_trunc 分组 → COUNT 聚合
   */
  async getEmotionTrend(
    userId: string,
    query: EmotionTrendQueryDto,
  ): Promise<EmotionTrendItem[]> {
    const { period = 'month', count = 6 } = query;
    const truncUnit = period === 'week' ? 'week' : 'month';

    this.logger.log(`情绪趋势: userId=${userId}, period=${period}, count=${count}`);

    const results = await this.dreamRepo.query(
      `
      SELECT
        to_char(date_trunc($1, d."createdAt"), 'YYYY-MM-DD') AS date,
        emotion,
        COUNT(*)::int AS count
      FROM dreams d,
        unnest(d."emotionTags") AS emotion
      WHERE d."userId" = $2
        AND d."deletedAt" IS NULL
        AND d."createdAt" >= date_trunc($1, NOW()) - ($3 || ' ' || $1)::interval
      GROUP BY date_trunc($1, d."createdAt"), emotion
      ORDER BY date_trunc($1, d."createdAt") ASC, count DESC
      `,
      [truncUnit, userId, count.toString()],
    );

    return results as EmotionTrendItem[];
  }

  /**
   * 象征频次排行
   *
   * 从 dreams.symbols 数组字段统计高频象征词。
   * 为什么用 dreams.symbols 而非从 messages JSONB 提取？
   * - JSONB 嵌套查询脆弱，tool 返回格式变化会导致 SQL 报错
   * - 独立数组字段 unnest + GROUP BY 简单可靠
   */
  async getSymbolRank(
    userId: string,
    query: SymbolRankQueryDto,
  ): Promise<SymbolRankItem[]> {
    const { limit = 10 } = query;

    this.logger.log(`象征排行: userId=${userId}, limit=${limit}`);

    const results = await this.dreamRepo.query(
      `
      SELECT
        symbol,
        COUNT(*)::int AS count,
        MAX(d."createdAt") AS "lastSeenAt"
      FROM dreams d,
        unnest(d.symbols) AS symbol
      WHERE d."userId" = $1
        AND d."deletedAt" IS NULL
        AND array_length(d.symbols, 1) > 0
      GROUP BY symbol
      ORDER BY count DESC, symbol ASC
      LIMIT $2
      `,
      [userId, limit],
    );

    return results as SymbolRankItem[];
  }

  /**
   * 概览统计
   *
   * 总梦境数、总解析数、连续记录天数、本月记录数。
   * 连续记录天数：从今天往前数，连续有 dreamDate 记录的天数。
   */
  async getOverview(userId: string): Promise<OverviewStatistics> {
    this.logger.log(`概览统计: userId=${userId}`);

    // 并行查询四个指标
    const [totalDreams, totalInterpretations, thisMonthDreams, streakDays] =
      await Promise.all([
        this.countDreams(userId),
        this.countInterpretations(userId),
        this.countThisMonthDreams(userId),
        this.calculateStreak(userId),
      ]);

    return { totalDreams, totalInterpretations, streakDays, thisMonthDreams };
  }

  private async countDreams(userId: string): Promise<number> {
    // TypeORM 自动过滤软删除记录（@DeleteDateColumn），无需手动加 deletedAt 条件
    return this.dreamRepo.count({ where: { userId } });
  }

  private async countInterpretations(userId: string): Promise<number> {
    return this.conversationRepo.count({ where: { userId } });
  }

  private async countThisMonthDreams(userId: string): Promise<number> {
    const result = await this.dreamRepo.query(
      `
      SELECT COUNT(*)::int AS count
      FROM dreams
      WHERE "userId" = $1
        AND "deletedAt" IS NULL
        AND "createdAt" >= date_trunc('month', NOW())
      `,
      [userId],
    );
    return result[0]?.count ?? 0;
  }

  /**
   * 计算连续记录天数
   *
   * 从今天往前数，连续有 dreamDate 记录的天数。
   * 使用窗口函数 ROW_NUMBER 检测日期间断。
   */
  private async calculateStreak(userId: string): Promise<number> {
    const result = await this.dreamRepo.query(
      `
      WITH daily AS (
        SELECT DISTINCT "dreamDate"::date AS d
        FROM dreams
        WHERE "userId" = $1
          AND "deletedAt" IS NULL
          AND "dreamDate" IS NOT NULL
        ORDER BY d DESC
      ),
      numbered AS (
        SELECT d, d - (ROW_NUMBER() OVER (ORDER BY d DESC))::int * INTERVAL '1 day' AS grp
        FROM daily
      )
      SELECT COUNT(*)::int AS streak
      FROM numbered
      WHERE grp = (SELECT grp FROM numbered WHERE d = CURRENT_DATE)
        AND d <= CURRENT_DATE
      `,
      [userId],
    );
    return result[0]?.streak ?? 0;
  }
}
