import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import type { MediaMemoryType } from '../entities/user-media-memory.entity';

const MEDIA_MEMORY_TYPES: MediaMemoryType[] = ['image', 'audio', 'file'];

export class ListMediaMemoriesDto {
  @ApiPropertyOptional({
    description: '媒体类型筛选',
    enum: MEDIA_MEMORY_TYPES,
  })
  @IsOptional()
  @IsIn(MEDIA_MEMORY_TYPES, { message: 'mediaType 不是受支持的类型' })
  mediaType?: MediaMemoryType;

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
