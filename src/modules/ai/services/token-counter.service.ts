import { Injectable, Logger } from '@nestjs/common';
import type { TokenUsage } from '../providers/ai-provider.interface';

/**
 * Token 用量记录
 *
 * 记录单次 AI 调用的完整信息，用于成本分析和监控。
 */
export interface TokenRecord {
  /** 使用的模型名称 */
  model: string;
  /** Token 用量 */
  usage: TokenUsage;
  /** 调用时间 */
  timestamp: Date;
  /** 是否为降级调用 */
  isFallback: boolean;
}

/**
 * Token 用量统计服务
 *
 * 当前实现：内存记录 + 日志输出。
 * 后续可扩展为写入数据库（interpretations.token_count 字段）。
 *
 * 为什么不直接写数据库？
 * - M3 是 AI 服务层，不应该依赖业务表（interpretations）
 * - Token 记录由 M4 的 InterpretationService 负责持久化
 * - M3 只负责统计和暴露数据，不负责存储
 */
@Injectable()
export class TokenCounterService {
  private readonly logger = new Logger(TokenCounterService.name);

  /** 内存中的 Token 记录（最近 1000 条） */
  private readonly records: TokenRecord[] = [];
  private readonly maxRecords = 1000;

  /**
   * 记录一次 AI 调用的 Token 用量
   *
   * 异步操作，失败不阻断主流程
   */
  record(model: string, usage: TokenUsage, isFallback = false): void {
    const record: TokenRecord = {
      model,
      usage,
      timestamp: new Date(),
      isFallback,
    };

    // 环形缓冲：超过上限时移除最早的记录
    if (this.records.length >= this.maxRecords) {
      this.records.shift();
    }
    this.records.push(record);

    this.logger.log(
      `Token 用量: model=${model}, prompt=${usage.promptTokens}, completion=${usage.completionTokens}, total=${usage.totalTokens}${isFallback ? ' (降级)' : ''}`,
    );
  }

  /**
   * 获取最近的 Token 记录
   */
  getRecentRecords(limit = 50): TokenRecord[] {
    return this.records.slice(-limit);
  }

  /**
   * 获取汇总统计
   */
  getSummary(): {
    totalCalls: number;
    totalTokens: number;
    fallbackCalls: number;
  } {
    const totalCalls = this.records.length;
    const totalTokens = this.records.reduce(
      (sum, r) => sum + r.usage.totalTokens,
      0,
    );
    const fallbackCalls = this.records.filter((r) => r.isFallback).length;

    return { totalCalls, totalTokens, fallbackCalls };
  }
}
