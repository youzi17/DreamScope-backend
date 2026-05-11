import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsInt,
  Min,
  Max,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';

/**
 * 检索请求
 */
export class RetrievalDto {
  @ApiProperty({ description: '查询文本', example: '梦中的水代表什么' })
  @IsString()
  @IsNotEmpty({ message: '查询文本不能为空' })
  query!: string;

  @ApiPropertyOptional({
    description: '心理学派筛选',
    example: 'freudian',
  })
  @IsOptional()
  @IsString()
  school?: string;

  @ApiPropertyOptional({
    description: '返回结果数量',
    default: 10,
    minimum: 1,
    maximum: 50,
    example: 10,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'topK 必须是整数' })
  @Min(1, { message: 'topK 最小为 1' })
  @Max(50, { message: 'topK 最大为 50' })
  topK?: number = 10;
}
