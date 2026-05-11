import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsIn,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import type { MemoryItemType } from '../entities/user-memory-item.entity';

const MEMORY_ITEM_TYPES: MemoryItemType[] = [
  'preference',
  'experience',
  'constraint',
  'goal',
  'theme',
];

export class CreateMemoryItemDto {
  @ApiProperty({
    description: '长期记忆类型',
    enum: MEMORY_ITEM_TYPES,
    example: 'preference',
  })
  @IsString()
  @IsIn(MEMORY_ITEM_TYPES, { message: 'memoryType 不是受支持的类型' })
  memoryType!: MemoryItemType;

  @ApiPropertyOptional({
    description: '长期记忆标题',
    example: '偏好简洁回答',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiProperty({
    description: '长期记忆文本',
    example: '用户更喜欢简洁直接的解释，不喜欢过度铺垫。',
  })
  @IsString()
  @MinLength(1, { message: 'content 不能为空' })
  content!: string;

  @ApiPropertyOptional({
    description: '半结构化补充字段',
    example: { answerStyle: 'concise', avoidMedicalTone: true },
  })
  @IsOptional()
  @IsObject()
  jsonPayload?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: '置信度，0 到 1 之间',
    example: 0.82,
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1)
  confidence?: number;

  @ApiPropertyOptional({
    description: '来源消息 ID',
    example: '1f3a06a3-5df5-4788-aa65-f4bb8f2fdba1',
  })
  @IsOptional()
  @IsUUID('4', { message: 'sourceMessageId 必须是合法 UUID' })
  sourceMessageId?: string;

  @ApiPropertyOptional({
    description: '来源会话 ID',
    example: '95c4d0a1-0eb4-4f79-8094-d0e9dd01a2c7',
  })
  @IsOptional()
  @IsUUID('4', { message: 'sourceConversationId 必须是合法 UUID' })
  sourceConversationId?: string;

  @ApiPropertyOptional({
    description: '生效开始时间',
    example: '2026-03-25T10:00:00.000Z',
  })
  @IsOptional()
  @IsDateString({}, { message: 'validFrom 必须是合法日期字符串' })
  validFrom?: string;

  @ApiPropertyOptional({
    description: '生效结束时间',
    example: '2026-12-31T23:59:59.000Z',
  })
  @IsOptional()
  @IsDateString({}, { message: 'validTo 必须是合法日期字符串' })
  validTo?: string;
}
