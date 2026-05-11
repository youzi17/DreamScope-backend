import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import type { MemoryRouteLabel } from '../services/query-router.service';

const MEMORY_ROUTE_LABELS: MemoryRouteLabel[] = [
  'profile_fact',
  'semi_structured_memory',
  'session_context',
  'knowledge_rag',
  'multimodal',
];

export class MemoryTraceQueryDto {
  @ApiPropertyOptional({
    description: '近几天的数据，默认不限制',
    example: 7,
  })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(30)
  days?: number;

  @ApiPropertyOptional({
    description: '最近日志条数，默认 20，最大 100',
    example: 20,
  })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({
    description: '是否只看缓存命中或未命中',
    example: true,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined) {
      return undefined;
    }
    return value === 'true' || value === true;
  })
  @IsBoolean()
  cacheHit?: boolean;

  @ApiPropertyOptional({
    description: '按路由标签筛选',
    enum: MEMORY_ROUTE_LABELS,
    example: 'knowledge_rag',
  })
  @IsOptional()
  @IsIn(MEMORY_ROUTE_LABELS, { message: 'routeLabel 不是受支持的类型' })
  routeLabel?: MemoryRouteLabel;

  @ApiPropertyOptional({
    description: '按会话 ID 筛选',
    example: '95c4d0a1-0eb4-4f79-8094-d0e9dd01a2c7',
  })
  @IsOptional()
  @IsUUID('4', { message: 'conversationId 必须是合法 UUID' })
  conversationId?: string;
}
