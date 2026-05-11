import { IsIn } from 'class-validator';

/**
 * 导出请求 DTO
 */
export class ExportRequestDto {
  /** 导出格式：目前仅支持 json，后续扩展 pdf */
  @IsIn(['json'])
  format!: 'json';
}

/** 导出响应 */
export interface ExportResult {
  /** 文件 ID，用于下载 */
  fileId: string;
  /** 过期时间 */
  expiresAt: Date;
}
