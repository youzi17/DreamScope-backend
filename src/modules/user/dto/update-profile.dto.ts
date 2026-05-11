import { IsString, IsUrl, IsOptional, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

/** 更新个人资料请求 */
export class UpdateProfileDto {
  @ApiPropertyOptional({ description: '昵称', example: '梦境探索者' })
  @IsOptional()
  @IsString()
  @MaxLength(50, { message: '昵称最多 50 个字符' })
  nickname?: string;

  @ApiPropertyOptional({ description: '头像 URL' })
  @IsOptional()
  @IsUrl({}, { message: '头像必须是有效的 URL' })
  @MaxLength(500)
  avatar?: string;
}
