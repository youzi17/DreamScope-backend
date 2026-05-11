import { IsString, IsMobilePhone, MinLength, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/** 注册请求 */
export class RegisterDto {
  @ApiProperty({ description: '手机号', example: '13800138000' })
  @IsMobilePhone('zh-CN', {}, { message: '请输入有效的手机号' })
  phone!: string;

  /**
   * 密码上限 72 字节：bcrypt 只处理前 72 字节，超出部分会被截断，
   * 限制为 72 避免用户误以为更长的密码更安全
   */
  @ApiProperty({ description: '密码（6-72位）', example: 'password123' })
  @IsString()
  @MinLength(6, { message: '密码至少 6 个字符' })
  @MaxLength(72, { message: '密码最多 72 个字符' })
  password!: string;
}

/** 登录请求 */
export class LoginDto {
  @ApiProperty({ description: '手机号', example: '13800138000' })
  @IsMobilePhone('zh-CN', {}, { message: '请输入有效的手机号' })
  phone!: string;

  @ApiProperty({ description: '密码', example: 'password123' })
  @IsString()
  password!: string;
}
