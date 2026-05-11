import { Injectable, Logger } from '@nestjs/common';
import { AiService } from '../../ai/ai.service';
import { ConversationService } from '../../conversation/conversation.service';
import { DreamService } from '../../dream/dream.service';
import { Dream } from '../../dream/entities/dream.entity';
import { PromptBuilderService } from './prompt-builder.service';
import type { AgentEventDto, AgentUsageDto } from '../dto/agent-event.dto';
import type { DreamComparisonParams } from '../dto/intent-classification.dto';

/**
 * 梦境对比 Pipeline
 *
 * 固定流程：检索相关梦境 → LLM 对比分析。
 * 不需要 Agent ReAct 循环，因为对比是单步操作。
 *
 * 为什么限制最多 3 个梦境？
 * - 超过 3 个梦境的对比上下文过长，LLM 输出质量下降
 * - 用户通常只关心 2-3 个梦境之间的关系
 */
@Injectable()
export class ComparisonPipelineService {
  private readonly logger = new Logger(ComparisonPipelineService.name);
  private readonly maxDreamsToCompare = 3;

  constructor(
    private readonly aiService: AiService,
    private readonly dreamService: DreamService,
    private readonly conversationService: ConversationService,
    private readonly promptBuilder: PromptBuilderService,
  ) {}

  /**
   * 执行梦境对比 Pipeline
   *
   * @param userId - 当前用户 ID
   * @param conversationId - 当前对话 ID（用于持久化回复）
   * @param currentDream - 当前会话关联的梦境
   * @param userQuestion - 用户原始问题
   * @param params - 意图分类器提取的对比参数
   */
  async *execute(
    userId: string,
    conversationId: string,
    currentDream: Dream,
    userQuestion: string,
    params: DreamComparisonParams,
  ): AsyncIterable<AgentEventDto> {
    const usage = this.createEmptyUsage();

    yield { type: 'thinking', content: '正在检索相关梦境...' };

    // 1. 定位要对比的梦境
    const dreams = await this.findDreamsToCompare(
      userId,
      currentDream,
      params,
    );

    if (dreams.length < 2) {
      // 找不到足够的梦境进行对比，给出友好提示
      const fallbackContent = dreams.length === 1
        ? '只找到当前这一个梦境，无法进行对比。请尝试描述更具体的关键词，或者先记录更多梦境。'
        : '未找到匹配的梦境记录。请尝试描述更具体的关键词。';

      await this.conversationService.createAssistantMessage(
        conversationId,
        fallbackContent,
        0,
      );

      for (const chunk of this.chunkText(fallbackContent)) {
        yield { type: 'token', content: chunk };
      }
      yield { type: 'done', usage };
      return;
    }

    yield {
      type: 'tool_result',
      name: 'dream_search',
      summary: `找到 ${dreams.length} 条梦境，准备对比分析`,
    };

    // 2. 构建对比数据
    const dreamsData = this.formatDreamsForComparison(dreams);

    // 3. LLM 对比分析
    yield { type: 'thinking', content: '正在进行对比分析...' };

    const messages = this.promptBuilder.buildComparisonMessages(
      userQuestion,
      dreamsData,
    );
    const response = await this.aiService.chat(messages, {
      temperature: 0.4,
      maxTokens: 2048,
    });

    usage.promptTokens += response.usage.promptTokens;
    usage.completionTokens += response.usage.completionTokens;
    usage.totalTokens += response.usage.totalTokens;

    const finalContent = response.content.trim();

    // 4. 持久化 assistant 消息
    await this.conversationService.createAssistantMessage(
      conversationId,
      finalContent,
      response.usage.completionTokens,
    );

    // 5. 模拟流式输出
    for (const chunk of this.chunkText(finalContent)) {
      yield { type: 'token', content: chunk };
    }

    yield { type: 'done', usage };
  }

  /**
   * 查找要对比的梦境
   *
   * 策略：
   * 1. 如果 includeCurrentDream=true，当前梦境作为基准
   * 2. 用 dreamKeywords 搜索其他梦境
   * 3. 去重 + 限制最多 maxDreamsToCompare 条
   */
  private async findDreamsToCompare(
    userId: string,
    currentDream: Dream,
    params: DreamComparisonParams,
  ): Promise<Dream[]> {
    const dreamsMap = new Map<string, Dream>();

    // 当前梦境作为基准
    if (params.includeCurrentDream) {
      dreamsMap.set(currentDream.id, currentDream);
    }

    // 用关键词搜索其他梦境
    for (const keyword of params.dreamKeywords) {
      if (dreamsMap.size >= this.maxDreamsToCompare) break;

      try {
        const result = await this.dreamService.findAll(userId, {
          keyword,
          page: 1,
          pageSize: 5,
        });

        for (const dream of result.items) {
          if (dreamsMap.size >= this.maxDreamsToCompare) break;
          // 去重：不重复添加已有的梦境
          if (!dreamsMap.has(dream.id)) {
            dreamsMap.set(dream.id, dream);
          }
        }
      } catch (error) {
        this.logger.warn(
          `关键词搜索失败: keyword="${keyword}", error=${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    return [...dreamsMap.values()];
  }

  /** 将梦境列表格式化为 LLM 可读的对比数据 */
  private formatDreamsForComparison(dreams: Dream[]): string {
    return dreams
      .map((dream, index) => {
        const emotions = dream.emotionTags.length > 0
          ? dream.emotionTags.join('、')
          : '未标注';
        const symbols = dream.symbols?.length > 0
          ? dream.symbols.join('、')
          : '未提取';

        return [
          `--- 梦境 ${index + 1} ---`,
          `标题：${dream.title}`,
          `日期：${dream.dreamDate ?? '未标记'}`,
          `情绪标签：${emotions}`,
          `象征元素：${symbols}`,
          `内容：${dream.content}`,
        ].join('\n');
      })
      .join('\n\n');
  }

  private createEmptyUsage(): AgentUsageDto {
    return { promptTokens: 0, completionTokens: 0, totalTokens: 0, toolCalls: 0 };
  }

  private chunkText(content: string): string[] {
    const chunks: string[] = [];
    for (let index = 0; index < content.length; index += 24) {
      chunks.push(content.slice(index, index + 24));
    }
    return chunks;
  }
}
