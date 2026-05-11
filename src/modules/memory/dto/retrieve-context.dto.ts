import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';

export class RetrieveContextDto {
  @ApiProperty({
    description: '当前问题，用于调试上下文检索',
    example: '你还记得我更喜欢哪种解释风格吗？',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  query!: string;

  @ApiPropertyOptional({
    description: '关联会话 ID，可选',
    example: '95c4d0a1-0eb4-4f79-8094-d0e9dd01a2c7',
  })
  @IsOptional()
  @IsUUID('4', { message: 'conversationId 必须是合法 UUID' })
  conversationId?: string;
}
