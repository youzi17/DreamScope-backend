/**
 * 统一 API 响应格式
 *
 * 所有接口返回都走这个结构，前端只需要判断 success 字段：
 * - 成功：{ success: true, data: {...}, message: 'ok' }
 * - 失败：{ success: false, data: null, message: '错误信息', statusCode: 400 }
 */
export class ApiResponse<T> {
  success: boolean;
  data: T | null;
  message: string;
  statusCode: number;

  constructor(data: T | null, message: string, statusCode: number) {
    this.success = statusCode >= 200 && statusCode < 300;
    this.data = data;
    this.message = message;
    this.statusCode = statusCode;
  }

  /** 成功响应的快捷方法 */
  static ok<T>(data: T, message = 'ok'): ApiResponse<T> {
    return new ApiResponse(data, message, 200);
  }

  /** 创建成功的快捷方法 */
  static created<T>(data: T, message = 'created'): ApiResponse<T> {
    return new ApiResponse(data, message, 201);
  }

  /** 失败响应的快捷方法 */
  static error(message: string, statusCode = 400): ApiResponse<null> {
    return new ApiResponse(null, message, statusCode);
  }
}
