import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ConversationSummary } from '../entities/conversation-summary.entity';
import { ContextCacheService } from './context-cache.service';

interface UpsertConversationSummaryParams {
  conversationId: string;
  userId: string;
  dreamId?: string | null;
  summaryText: string;
  summaryJson?: Record<string, unknown>;
  coveredMessageCount?: number;
  updatedBy?: string | null;
}

@Injectable()
export class ConversationSummaryService {
  constructor(
    @InjectRepository(ConversationSummary)
    private readonly conversationSummaryRepository: Repository<ConversationSummary>,
    private readonly contextCacheService: ContextCacheService,
  ) {}

  async getByConversationId(
    conversationId: string,
  ): Promise<ConversationSummary | null> {
    return this.conversationSummaryRepository.findOne({
      where: { conversationId },
    });
  }

  async upsertSummary(
    params: UpsertConversationSummaryParams,
  ): Promise<ConversationSummary> {
    const existing = await this.getByConversationId(params.conversationId);
    const nextVersion = existing ? existing.version + 1 : 1;

    const entity = this.conversationSummaryRepository.create({
      ...(existing ?? {}),
      conversationId: params.conversationId,
      userId: params.userId,
      dreamId: params.dreamId ?? existing?.dreamId ?? null,
      summaryText: params.summaryText,
      summaryJson: params.summaryJson ?? existing?.summaryJson ?? {},
      coveredMessageCount:
        params.coveredMessageCount ?? existing?.coveredMessageCount ?? 0,
      updatedBy: params.updatedBy ?? existing?.updatedBy ?? null,
      version: nextVersion,
    });

    const saved = await this.conversationSummaryRepository.save(entity);
    await this.contextCacheService.invalidateByConversation(
      params.conversationId,
    );
    return saved;
  }

  async refreshFromMessages(params: {
    conversationId: string;
    userId: string;
    dreamId?: string | null;
    messages: Array<{
      role: 'user' | 'assistant' | 'tool';
      content: string;
      toolName?: string | null;
    }>;
    updatedBy?: string | null;
  }): Promise<ConversationSummary> {
    const summaryText = this.buildAutomaticSummary(params.messages);

    return this.upsertSummary({
      conversationId: params.conversationId,
      userId: params.userId,
      dreamId: params.dreamId,
      summaryText,
      summaryJson: {
        messageCount: params.messages.length,
        latestUserMessage: this.findLatestMessage(params.messages, 'user'),
        latestAssistantMessage: this.findLatestMessage(
          params.messages,
          'assistant',
        ),
      },
      coveredMessageCount: params.messages.length,
      updatedBy: params.updatedBy ?? 'agent',
    });
  }

  private buildAutomaticSummary(
    messages: Array<{
      role: 'user' | 'assistant' | 'tool';
      content: string;
      toolName?: string | null;
    }>,
  ): string {
    const latestUser = this.findLatestMessage(messages, 'user');
    const latestAssistant = this.findLatestMessage(messages, 'assistant');
    const toolNames = [
      ...new Set(
        messages
          .filter((message) => message.role === 'tool' && message.toolName)
          .map((message) => message.toolName as string),
      ),
    ];
    const recentWindow = messages.slice(-6).map((message) => {
      const roleLabel =
        message.role === 'tool'
          ? `tool:${message.toolName ?? 'unknown'}`
          : message.role;
      return `[${roleLabel}] ${this.compactText(message.content, 120)}`;
    });

    const sections = [
      latestUser
        ? `最近用户关注：${this.compactText(latestUser.content, 180)}`
        : null,
      latestAssistant
        ? `最近系统回应：${this.compactText(latestAssistant.content, 180)}`
        : null,
      toolNames.length > 0 ? `最近使用工具：${toolNames.join('、')}` : null,
      recentWindow.length > 0
        ? `最近对话片段：\n${recentWindow.join('\n')}`
        : null,
    ].filter((item): item is string => item !== null);

    return sections.join('\n\n');
  }

  private findLatestMessage(
    messages: Array<{
      role: 'user' | 'assistant' | 'tool';
      content: string;
      toolName?: string | null;
    }>,
    role: 'user' | 'assistant',
  ) {
    return [...messages].reverse().find((message) => message.role === role) ?? null;
  }

  private compactText(content: string, maxLength: number): string {
    const normalized = content.replace(/\s+/g, ' ').trim();
    if (normalized.length <= maxLength) {
      return normalized;
    }
    return `${normalized.slice(0, maxLength)}...`;
  }
}
