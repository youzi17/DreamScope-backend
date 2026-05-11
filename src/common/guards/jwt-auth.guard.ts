import { Injectable, ExecutionContext } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * JWT 认证守卫
 *
 * 继承 AuthGuard('jwt')，触发 JwtStrategy 的验证流程。
 * 用法：在 Controller 方法上加 @UseGuards(JwtAuthGuard)
 *
 * 为什么要单独封装而不是直接用 AuthGuard('jwt')？
 * 1. 方便后续扩展（比如加白名单、角色判断）
 * 2. 避免到处写字符串 'jwt'，改名时只改一处
 */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {
  /**
   * 可以在这里做额外的权限判断
   * 返回 true 放行，返回 false 或抛异常拒绝
   */
  canActivate(context: ExecutionContext) {
    return super.canActivate(context);
  }
}
