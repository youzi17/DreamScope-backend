import { IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 日历数据请求 DTO
 */
export class CalendarQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(2020)
  @Max(2100)
  year!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(12)
  month!: number;
}

/** 日历数据响应 */
export interface CalendarData {
  /** 有梦境记录的日期列表（YYYY-MM-DD 格式） */
  dates: string[];
  /** 每个日期的梦境数量 */
  dreamCountByDate: Record<string, number>;
}
