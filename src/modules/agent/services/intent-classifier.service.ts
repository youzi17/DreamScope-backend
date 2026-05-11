import { Injectable, Logger } from '@nestjs/common';
import { AiService } from '../../ai/ai.service';
import { Dream } from '../../dream/entities/dream.entity';
import { Message } from '../../conversation/entities/message.entity';
import { PromptBuilderService } from './prompt-builder.service';
import type {
  IntentClassificationResult,
  IntentType,
} from '../dto/intent-classification.dto';

/**
 * LLM 意图分类器
 *
 * 职责：判断用户在对话中的意图，路由到不同的处理 Pipeline。
 *
 * 为什么用 LLM 而非正则/规则？
 * - 意图分类是高风险决策（错误分类 = 走错 Pipeline），需要语义理解
 * - 用户表达方式多样（"上周几个噩梦" vs "最近噩梦多不多"），正则难以穷举
 * - chatStructured(temperature=0) 输出稳定，自带重试机制
 *
 * 为什么不用 Embedding 相似度路由？
 * - 需要维护示例话语库，增加运维成本
 * - 项目规模不大（3 种意图），LLM 分类的延迟（~500ms）可接受
 */
@Injectable()
export class IntentClassifierService {
  private readonly logger = new Logger(IntentClassifierService.name);

  constructor(
    private readonly aiService: AiService,
    private readonly promptBuilder: PromptBuilderService,
  ) {}

  /**
   * 分类用户意图
   *
   * @param userInput - 用户输入的消息
   * @param dream - 当前会话关联的梦境（提供上下文）
   * @param recentHistory - 最近的对话历史（帮助判断上下文延续）
   * @returns 分类结果，包含意图类型和 Pipeline 参数
   */
  async classify(
    userInput: string,
    dream: Dream,
    recentHistory: Message[],
  ): Promise<IntentClassificationResult> {
    try {
      const messages = this.promptBuilder.buildIntentClassificationMessages(
        userInput,
        dream,
        recentHistory,
      );

      const { data } = await this.aiService.chatStructured<IntentClassificationResult>(
        messages,
        'intent-classification',
      );

      // 校验返回的 intent 是否合法
      if (!this.isValidIntent(data.intent)) {
        this.logger.warn(
          `意图分类返回非法类型: ${String(data.intent)}，降级为 dream_follow_up`,
        );
        return this.buildFallbackResult(userInput);
      }

      this.logger.log(
        `意图分类完成: intent=${data.intent}, reason="${data.reason}"`,
      );
      return data;
    } catch (error) {
      // 分类失败时降级为追问，保证最坏情况等于现有行为
      this.logger.warn(
        `意图分类失败，降级为 dream_follow_up: ${error instanceof Error ? error.message : String(error)}`,
      );
      return this.buildFallbackResult(userInput);
    }
  }

  /** 校验意图类型是否合法 */
  private isValidIntent(intent: string): intent is IntentType {
    return ['dream_follow_up', 'statistics_query', 'dream_comparison'].includes(
      intent,
    );
  }

  /** 构建降级结果：默认走追问 Pipeline */
  private buildFallbackResult(userInput: string): IntentClassificationResult {
    return {
      intent: 'dream_follow_up',
      reason: `分类失败或不确定，降级为追问。原始输入: "${userInput.substring(0, 50)}"`,
      params: { type: 'follow_up' },
    };
  }
}
