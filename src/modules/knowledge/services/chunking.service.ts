import { Injectable, Logger } from '@nestjs/common';
import {
  ChunkingStrategy,
  ChunkResult,
  ChunkingOptions,
} from '../strategies/chunking/chunking-strategy.interface';
import { FixedLengthStrategy } from '../strategies/chunking/fixed-length.strategy';
import { ParagraphStrategy } from '../strategies/chunking/paragraph.strategy';
import { RecursiveStrategy } from '../strategies/chunking/recursive.strategy';

/**
 * 分块策略类型
 */
export type ChunkingStrategyType = 'fixed' | 'paragraph' | 'recursive';

/**
 * 分块服务
 *
 * 负责选择和执行分块策略。
 *
 * 设计决策：
 * - 使用策略模式，方便扩展新的分块算法
 * - 默认使用 recursive 策略，自适应文档结构
 * - 分块结果包含序号，便于追踪来源
 */
@Injectable()
export class ChunkingService {
  private readonly logger = new Logger(ChunkingService.name);
  private readonly strategies: Map<ChunkingStrategyType, ChunkingStrategy>;

  constructor() {
    // 注册所有分块策略
    this.strategies = new Map<ChunkingStrategyType, ChunkingStrategy>([
      ['fixed', new FixedLengthStrategy()],
      ['paragraph', new ParagraphStrategy()],
      ['recursive', new RecursiveStrategy()],
    ]);

    this.logger.log(
      `分块服务初始化完成，支持策略: ${Array.from(this.strategies.keys()).join(', ')}`,
    );
  }

  /**
   * 分块文档
   *
   * @param content - 文档内容
   * @param strategyType - 分块策略类型
   * @param options - 分块选项
   * @returns 分块结果数组
   */
  chunk(
    content: string,
    strategyType: ChunkingStrategyType = 'recursive',
    options?: ChunkingOptions,
  ): ChunkResult[] {
    const strategy = this.strategies.get(strategyType);
    if (!strategy) {
      throw new Error(`未知的分块策略: ${strategyType}`);
    }

    this.logger.debug(
      `开始分块: 策略=${strategyType}, 内容长度=${content.length}`,
    );

    const chunks = strategy.chunk(content, options);

    this.logger.log(`分块完成: 策略=${strategyType}, 分块数=${chunks.length}`);

    return chunks;
  }

  /**
   * 获取可用的分块策略列表
   */
  getAvailableStrategies(): ChunkingStrategyType[] {
    return Array.from(this.strategies.keys());
  }
}
