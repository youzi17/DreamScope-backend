import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsObject, IsOptional, IsString, MaxLength, Min } from 'class-validator';

export class UpsertConversationSummaryDto {
  @ApiProperty({
    description: '会话摘要文本',
    example: '用户正在围绕同一个溺水梦追问，偏好更简洁的解释风格。',
  })
  @IsString()
  @MaxLength(5000)
  summaryText!: string;

  @ApiPropertyOptional({
    description: '结构化摘要',
    example: {
      topics: ['溺水', '失控感'],
      unresolvedQuestions: ['水在拉康理论中的含义'],
    },
  })
  @IsOptional()
  @IsObject()
  summaryJson?: Record<string, unknown>;

  @ApiPropertyOptional({
    description: '摘要已覆盖的消息数',
    example: 12,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  coveredMessageCount?: number;

  @ApiPropertyOptional({
    description: '摘要更新方',
    example: 'manual',
  })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  updatedBy?: string;
}
