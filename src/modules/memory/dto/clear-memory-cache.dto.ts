import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';

export class ClearMemoryCacheDto {
  @ApiPropertyOptional({
    description: '只清理某个会话的缓存；不传则清理当前用户的记忆缓存',
    example: '95c4d0a1-0eb4-4f79-8094-d0e9dd01a2c7',
  })
  @IsOptional()
  @IsUUID('4', { message: 'conversationId 必须是合法 UUID' })
  conversationId?: string;
}
