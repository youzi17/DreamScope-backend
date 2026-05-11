import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { MemoryRouteLabel } from '../services/query-router.service';

const MEMORY_ROUTE_LABELS: MemoryRouteLabel[] = [
  'profile_fact',
  'semi_structured_memory',
  'session_context',
  'knowledge_rag',
  'multimodal',
];

export class MemoryEvaluationDatasetItemDto {
  @ApiPropertyOptional({
    description: '样本标签，便于人工识别',
    example: '用户偏好召回',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  label?: string;

  @ApiProperty({
    description: '待评测查询',
    example: '你还记得我更喜欢什么风格的解释吗？',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  query!: string;

  @ApiPropertyOptional({
    description: '关联会话 ID，评测时会加载该会话最近消息',
    example: '95c4d0a1-0eb4-4f79-8094-d0e9dd01a2c7',
  })
  @IsOptional()
  @IsUUID('4', { message: 'conversationId 必须是合法 UUID' })
  conversationId?: string;

  @ApiPropertyOptional({
    description: '预期命中的路由标签',
    enum: MEMORY_ROUTE_LABELS,
    isArray: true,
    example: ['semi_structured_memory'],
  })
  @IsOptional()
  @IsArray()
  @IsIn(MEMORY_ROUTE_LABELS, {
    each: true,
    message: 'expectedRouteLabels 存在不受支持的路由标签',
  })
  expectedRouteLabels?: MemoryRouteLabel[];

  @ApiPropertyOptional({
    description: '预期应召回的长期记忆 ID',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true, message: 'expectedMemoryIds 必须全部为合法 UUID' })
  expectedMemoryIds?: string[];

  @ApiPropertyOptional({
    description: '预期应召回的媒体记忆 ID',
    type: [String],
  })
  @IsOptional()
  @IsArray()
  @IsUUID('4', { each: true, message: 'expectedMediaIds 必须全部为合法 UUID' })
  expectedMediaIds?: string[];

  @ApiPropertyOptional({
    description: '是否预期命中结构化画像',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  expectedProfileHit?: boolean;

  @ApiPropertyOptional({
    description: '是否预期命中会话摘要',
    example: true,
  })
  @IsOptional()
  @IsBoolean()
  expectedSummaryHit?: boolean;

  @ApiPropertyOptional({
    description: '参考答案，可用于 answer relevancy 对齐',
    example: '你更喜欢简洁直接的解释，不喜欢过度铺垫。',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  referenceAnswer?: string;

  @ApiPropertyOptional({
    description: '待评测候选答案；如果不传，则仅评测检索和路由，不算答案指标',
    example: '你更偏好简洁直接的解释风格。',
  })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  candidateAnswer?: string;

  @ApiPropertyOptional({
    description: '答案中必须包含的关键词，用于补充约束评测',
    type: [String],
    example: ['简洁', '直接'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  answerMustInclude?: string[];
}
