import {
  IsString,
  IsNotEmpty,
  MaxLength,
  IsOptional,
  IsIn,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * 上传文档请求
 */
export class UploadDocumentDto {
  @ApiProperty({ description: '文档标题', example: '梦的解析 - 第一章' })
  @IsString()
  @IsNotEmpty({ message: '文档标题不能为空' })
  @MaxLength(200, { message: '文档标题最多 200 个字符' })
  title!: string;

  @ApiProperty({
    description: '文档内容',
    example: '梦是愿望的达成，这个命题在心理分析中占据核心地位...',
  })
  @IsString()
  @IsNotEmpty({ message: '文档内容不能为空' })
  content!: string;

  @ApiPropertyOptional({
    description: '分块策略',
    enum: ['fixed', 'paragraph', 'recursive'],
    default: 'recursive',
    example: 'recursive',
  })
  @IsOptional()
  @IsString()
  @IsIn(['fixed', 'paragraph', 'recursive'], {
    message: '分块策略必须是 fixed、paragraph 或 recursive',
  })
  chunkingStrategy?: string;
}
