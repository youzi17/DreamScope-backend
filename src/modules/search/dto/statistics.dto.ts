import { IsOptional, IsString, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 情绪趋势请求 DTO
 */
export class EmotionTrendQueryDto {
  /** 时间粒度：week / month */
  @IsOptional()
  @IsString()
  period?: 'week' | 'month' = 'month';

  /** 查询最近几个周期，默认 6 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  count?: number = 6;
}

/** 情绪趋势数据点 */
export interface EmotionTrendItem {
  /** 时间标签（如 2026-03、2026-W12） */
  date: string;
  /** 情绪名称 */
  emotion: string;
  /** 出现次数 */
  count: number;
}

/**
 * 象征排行请求 DTO
 */
export class SymbolRankQueryDto {
  /** 返回 Top N，默认 10 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 10;
}

/** 象征排行数据项 */
export interface SymbolRankItem {
  /** 象征名称 */
  symbol: string;
  /** 出现次数 */
  count: number;
  /** 最近一次出现时间 */
  lastSeenAt: Date;
}

/** 概览统计 */
export interface OverviewStatistics {
  /** 总梦境数 */
  totalDreams: number;
  /** 总解析对话数 */
  totalInterpretations: number;
  /** 连续记录天数 */
  streakDays: number;
  /** 本月记录数 */
  thisMonthDreams: number;
}
