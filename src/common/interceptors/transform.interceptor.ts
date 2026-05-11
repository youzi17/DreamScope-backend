import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { ApiResponse } from '../dto/api-response.dto';

/**
 * 全局响应转换拦截器
 *
 * 自动把 Controller 返回的原始数据包装成 ApiResponse 格式。
 * Controller 里只需要 return data，不需要手动 new ApiResponse()。
 *
 * 注意：如果 Controller 已经返回了 ApiResponse 实例，则不会重复包装。
 */
@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponse<T>
> {
  intercept(
    _context: ExecutionContext,
    next: CallHandler,
  ): Observable<ApiResponse<T>> {
    return next.handle().pipe(
      map((data) => {
        // 已经是 ApiResponse 格式的直接返回
        if (data instanceof ApiResponse) {
          return data;
        }
        return ApiResponse.ok(data);
      }),
    );
  }
}
