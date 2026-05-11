import {
  IsOptional,
  IsString,
  IsInt,
  Min,
  Max,
  MinLength,
  Matches,
  ValidateIf,
} from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 全文搜索请求 DTO
 */
export class SearchQueryDto {
  /** 搜索关键词，至少 2 个字符（pg_trgm 对过短关键词无法使用索引） */
  @ValidateIf((o: SearchQueryDto) => o.keyword !== undefined && o.keyword !== '')
  @IsString()
  @MinLength(2, { message: '搜索关键词至少 2 个字符' })
  keyword?: string;

  /** 可选的梦境日期精确筛选（YYYY-MM-DD） */
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'dreamDate 必须是 YYYY-MM-DD 格式',
  })
  dreamDate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  pageSize?: number = 10;
}

/** 搜索结果中的梦境摘要 */
export interface SearchResultItem {
  id: string;
  title: string;
  /** 内容摘要（截取前 200 字） */
  contentPreview: string;
  emotionTags: string[];
  dreamDate: string | null;
  createdAt: Date;
  /** 命中来源：dream=梦境本身命中，message=解析消息命中 */
  matchSource: 'dream' | 'message';
}

/** 搜索响应 */
export interface SearchResult {
  items: SearchResultItem[];
  total: number;
  page: number;
  pageSize: number;
}
