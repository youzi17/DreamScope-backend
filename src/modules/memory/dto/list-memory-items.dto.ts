import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import type {
  MemoryItemStatus,
  MemoryItemType,
} from '../entities/user-memory-item.entity';

const MEMORY_ITEM_TYPES: MemoryItemType[] = [
  'preference',
  'experience',
  'constraint',
  'goal',
  'theme',
];

const MEMORY_ITEM_STATUSES: MemoryItemStatus[] = [
  'active',
  'superseded',
  'expired',
];

export class ListMemoryItemsDto {
  @ApiPropertyOptional({
    description: '长期记忆类型筛选',
    enum: MEMORY_ITEM_TYPES,
  })
  @IsOptional()
  @IsIn(MEMORY_ITEM_TYPES, { message: 'memoryType 不是受支持的类型' })
  memoryType?: MemoryItemType;

  @ApiPropertyOptional({
    description: '状态筛选',
    enum: MEMORY_ITEM_STATUSES,
  })
  @IsOptional()
  @IsIn(MEMORY_ITEM_STATUSES, { message: 'status 不是受支持的状态' })
  status?: MemoryItemStatus;

  @ApiPropertyOptional({
    description: '返回数量，默认 20，最大 100',
    example: 20,
  })
  @IsOptional()
  @Transform(({ value }) => Number(value))
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
