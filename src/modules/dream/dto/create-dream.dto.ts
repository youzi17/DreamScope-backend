import {
  IsArray,
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateDreamDto {
  @ApiProperty({ description: '梦境标题', example: '我在海上飞行' })
  @IsString()
  @MaxLength(200, { message: '标题最多 200 个字符' })
  title!: string;

  @ApiProperty({ description: '梦境正文', example: '我梦见自己在海面上飞行...' })
  @IsString()
  content!: string;

  @ApiPropertyOptional({
    description: '情绪标签',
    type: [String],
    example: ['焦虑', '好奇'],
  })
  @IsOptional()
  @IsArray({ message: 'emotionTags 必须是数组' })
  @IsString({ each: true, message: 'emotionTags 每项都必须是字符串' })
  emotionTags?: string[];

  @ApiPropertyOptional({
    description: '梦境发生日期',
    example: '2026-03-18',
  })
  @IsOptional()
  @IsDateString({}, { message: 'dreamDate 必须是合法日期' })
  dreamDate?: string;

  @ApiPropertyOptional({
    description: '可见性',
    enum: ['private', 'public'],
    example: 'private',
  })
  @IsOptional()
  @IsIn(['private', 'public'], {
    message: 'visibility 只能是 private 或 public',
  })
  visibility?: 'private' | 'public';
}
