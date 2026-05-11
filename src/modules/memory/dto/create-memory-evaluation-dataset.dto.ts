import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { MemoryEvaluationDatasetItemDto } from './memory-evaluation-dataset-item.dto';

export class CreateMemoryEvaluationDatasetDto {
  @ApiProperty({
    description: '评测数据集名称',
    example: '记忆检索回归集 v1',
  })
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiPropertyOptional({
    description: '评测数据集描述',
    example: '覆盖结构化画像、长期记忆、媒体记忆与知识路由。',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({
    description: '评测样本列表',
    type: [MemoryEvaluationDatasetItemDto],
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'items 至少需要一条评测样本' })
  @ValidateNested({ each: true })
  @Type(() => MemoryEvaluationDatasetItemDto)
  items!: MemoryEvaluationDatasetItemDto[];
}
