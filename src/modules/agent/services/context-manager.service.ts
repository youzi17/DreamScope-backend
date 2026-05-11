import { Injectable } from '@nestjs/common';
import { ChatMessage } from '../../ai/providers/ai-provider.interface';
import { Message } from '../../conversation/entities/message.entity';

/**
 * 上下文窗口管理
 *
 * 设计决策：
 * - 窗口内消息保持原始角色语义（包括 tool 消息带 toolCallId），
 *   让模型能正确理解 tool 调用链
 * - 超出窗口的旧消息压缩为纯文本摘要，节省 token
 */
@Injectable()
export class ContextManagerService {
  private readonly recentWindowSize = 10;
  private readonly summaryMaxLength = 2000;

  buildContext(history: Message[], prelude: string[] = []): ChatMessage[] {
    const preludeMessages = prelude.map((content) => ({
      role: 'system' as const,
      content,
    }));

    if (history.length <= this.recentWindowSize) {
      return [
        ...preludeMessages,
        ...history.map((message) => this.toRecentChatMessage(message)),
      ];
    }

    const recentMessages = history.slice(-this.recentWindowSize);
    const olderMessages = history.slice(0, -this.recentWindowSize);

    return [
      ...preludeMessages,
      {
        role: 'system',
        content: this.buildHistorySummary(olderMessages),
      },
      ...recentMessages.map((message) => this.toRecentChatMessage(message)),
    ];
  }

  private buildHistorySummary(history: Message[]): string {
    const summary = history
      .map((message) => {
        const role =
          message.role === 'tool'
            ? `tool:${message.toolName ?? 'unknown'}`
            : message.role;
        return `[${role}] ${message.content}`;
      })
      .join('\n')
      .slice(0, this.summaryMaxLength);

    return `以下是较早对话摘要，请在回答时保持上下文连续，但不要逐字复述：\n${summary}`;
  }

  /**
   * 窗口内消息保持原始角色语义
   *
   * 为什么 tool 消息要保留 role:'tool' + toolCallId：
   * OpenAI function calling 协议要求 tool 结果以 role:'tool' 形式
   * 追加到对话历史，模型才能正确关联 tool_call 和 tool_result
   */
  private toRecentChatMessage(message: Message): ChatMessage {
    if (message.role === 'tool') {
      return {
        role: 'tool',
        content: message.content,
        toolCallId: message.toolCallId ?? undefined,
      };
    }

    return {
      role: message.role === 'assistant' ? 'assistant' : 'user',
      content: message.content,
    };
  }
}

