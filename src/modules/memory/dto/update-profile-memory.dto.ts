import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsIn, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';

const PREFERRED_STYLES = ['freudian', 'lacanian', 'zhougong'] as const;

export class UpdateProfileMemoryDto {
  @ApiPropertyOptional({
    description: '出生日期，使用 ISO 日期格式',
    example: '1998-08-15',
  })
  @IsOptional()
  @IsDateString({}, { message: 'birthday 必须是合法日期字符串' })
  birthday?: string;

  @ApiPropertyOptional({ description: '性别', example: 'female' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  gender?: string;

  @ApiPropertyOptional({ description: '对话展示名', example: '小雨' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  displayName?: string;

  @ApiPropertyOptional({
    description: '偏好解析风格',
    enum: PREFERRED_STYLES,
    example: 'lacanian',
  })
  @IsOptional()
  @IsString()
  @IsIn(PREFERRED_STYLES, { message: 'preferredStyle 不是受支持的风格' })
  preferredStyle?: (typeof PREFERRED_STYLES)[number];

  @ApiPropertyOptional({
    description: '结构化偏好补充字段',
    example: { answerStyle: 'concise', prefersTheoryBoundary: true },
  })
  @IsOptional()
  @IsObject()
  preferencesJson?: Record<string, unknown>;
}
