import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsArray, IsIn, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import type { MediaMemoryType } from '../entities/user-media-memory.entity';

const MEDIA_MEMORY_TYPES: MediaMemoryType[] = ['image', 'audio', 'file'];

export class CreateMediaMemoryDto {
  @ApiProperty({
    description: '媒体类型',
    enum: MEDIA_MEMORY_TYPES,
    example: 'image',
  })
  @IsString()
  @IsIn(MEDIA_MEMORY_TYPES, { message: 'mediaType 不是受支持的类型' })
  mediaType!: MediaMemoryType;

  @ApiProperty({
    description: 'OSS 地址',
    example: 'https://oss.example.com/user/1/image.png',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  ossUrl!: string;

  @ApiPropertyOptional({
    description: '媒体内容描述',
    example: '一张海边夜晚的照片，画面里有模糊的水面和月光。',
  })
  @IsOptional()
  @IsString()
  caption?: string;

  @ApiPropertyOptional({
    description: '媒体与当前文本的关系说明',
    example: '用户说这张图让他联想到最近的溺水梦。',
  })
  @IsOptional()
  @IsString()
  relationText?: string;

  @ApiPropertyOptional({
    description: 'OCR 文本',
    example: 'Emergency Exit',
  })
  @IsOptional()
  @IsString()
  ocrText?: string;

  @ApiPropertyOptional({
    description: '标签与实体',
    example: ['water', 'night', 'moonlight'],
  })
  @IsOptional()
  @IsArray()
  tagsJson?: unknown[];

  @ApiPropertyOptional({
    description: '来源会话 ID',
    example: '95c4d0a1-0eb4-4f79-8094-d0e9dd01a2c7',
  })
  @IsOptional()
  @IsUUID('4', { message: 'conversationId 必须是合法 UUID' })
  conversationId?: string;

  @ApiPropertyOptional({
    description: '来源消息 ID',
    example: '1f3a06a3-5df5-4788-aa65-f4bb8f2fdba1',
  })
  @IsOptional()
  @IsUUID('4', { message: 'messageId 必须是合法 UUID' })
  messageId?: string;
}
