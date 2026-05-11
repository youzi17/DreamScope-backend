import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import { Request } from 'express';

/**
 * 当前用户信息的类型定义
 * JwtStrategy.validate() 返回什么，这里就定义什么
 */
export interface CurrentUserInfo {
  userId: string;
  phone: string;
}

/**
 * 自定义参数装饰器：获取当前登录用户
 *
 * 用法：
 *   @Get('profile')
 *   getProfile(@CurrentUser() user: CurrentUserInfo) { ... }
 *
 *   // 也可以只取某个字段
 *   @Get('profile')
 *   getProfile(@CurrentUser('userId') userId: string) { ... }
 *
 * 原理：JwtStrategy.validate() 的返回值被 Passport 挂到 request.user 上，
 * 这个装饰器就是从 request.user 里取值的语法糖。
 */
export const CurrentUser = createParamDecorator(
  (data: keyof CurrentUserInfo | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request>();
    const user = request.user as CurrentUserInfo;
    return data ? user?.[data] : user;
  },
);
