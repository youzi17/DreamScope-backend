import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Dream } from '../../dream/entities/dream.entity';
import type { CalendarQueryDto, CalendarData } from '../dto/calendar.dto';

/**
 * 日历数据服务
 *
 * 按月查询用户的梦境记录日期，返回"哪些天有记录"及每天的数量。
 * 前端日历组件用这些数据标记有记录的日期。
 */
@Injectable()
export class CalendarService {
  private readonly logger = new Logger(CalendarService.name);

  constructor(
    @InjectRepository(Dream)
    private readonly dreamRepo: Repository<Dream>,
  ) {}

  /**
   * 获取指定月份的日历数据
   */
  async getMonthData(
    userId: string,
    query: CalendarQueryDto,
  ): Promise<CalendarData> {
    const { year, month } = query;

    this.logger.log(`日历数据: userId=${userId}, ${year}-${month}`);

    // 计算月份的起止日期
    const startDate = `${year}-${String(month).padStart(2, '0')}-01`;
    // 下个月第一天（利用 PostgreSQL 日期运算）
    const endDate =
      month === 12
        ? `${year + 1}-01-01`
        : `${year}-${String(month + 1).padStart(2, '0')}-01`;

    const results = await this.dreamRepo.query(
      `
      SELECT
        "dreamDate"::text AS date,
        COUNT(*)::int AS count
      FROM dreams
      WHERE "userId" = $1
        AND "deletedAt" IS NULL
        AND "dreamDate" IS NOT NULL
        AND "dreamDate" >= $2::date
        AND "dreamDate" < $3::date
      GROUP BY "dreamDate"
      ORDER BY "dreamDate" ASC
      `,
      [userId, startDate, endDate],
    );

    const dates: string[] = [];
    const dreamCountByDate: Record<string, number> = {};

    for (const row of results as { date: string; count: number }[]) {
      dates.push(row.date);
      dreamCountByDate[row.date] = row.count;
    }

    return { dates, dreamCountByDate };
  }
}
