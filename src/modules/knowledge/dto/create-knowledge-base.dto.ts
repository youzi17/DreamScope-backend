import { IsString, IsNotEmpty, MaxLength, IsOptional } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * 创建知识库请求
 */
export class CreateKnowledgeBaseDto {
  @ApiProperty({ description: '知识库名称', example: '弗洛伊德学派知识库' })
  @IsString()
  @IsNotEmpty({ message: '知识库名称不能为空' })
  @MaxLength(100, { message: '知识库名称最多 100 个字符' })
  name!: string;

  @ApiPropertyOptional({
    description: '知识库描述',
    example: '包含弗洛伊德学派的核心理论文献',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000, { message: '知识库描述最多 1000 个字符' })
  description?: string;

  @ApiPropertyOptional({
    description: '心理学派标签',
    example: 'freudian',
    enum: ['freudian', 'jungian', 'adlerian', 'cognitive', 'behavioral'],
  })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '心理学派标签最多 50 个字符' })
  school?: string;
}
