import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Conversation } from './entities/conversation.entity';
import { Message } from './entities/message.entity';
import { Dream } from '../dream/entities/dream.entity';

@Injectable()
export class ConversationService {
  private readonly logger = new Logger(ConversationService.name);

  constructor(
    @InjectRepository(Conversation)
    private readonly conversationRepository: Repository<Conversation>,
    @InjectRepository(Message)
    private readonly messageRepository: Repository<Message>,
  ) {}

  async createForDream(dream: Dream, userId: string): Promise<Conversation> {
    const titleDate =
      dream.dreamDate ?? dream.createdAt.toISOString().slice(0, 10);
    const conversation = this.conversationRepository.create({
      dreamId: dream.id,
      userId,
      title: `梦境解析 - ${titleDate}`,
    });

    const saved = await this.conversationRepository.save(conversation);
    this.logger.log(`会话创建成功: conversationId=${saved.id}, dreamId=${dream.id}`);
    return saved;
  }

  async findOwnedConversation(id: string, userId: string): Promise<Conversation> {
    const conversation = await this.conversationRepository
      .createQueryBuilder('conversation')
      .innerJoinAndSelect(
        'conversation.dream',
        'dream',
        'dream.deletedAt IS NULL',
      )
      .where('conversation.id = :id', { id })
      .andWhere('conversation.userId = :userId', { userId })
      .andWhere('conversation.deletedAt IS NULL')
      .getOne();

    if (!conversation) {
      throw new NotFoundException('对话不存在');
    }

    return conversation;
  }

  async findByDream(dreamId: string, userId: string): Promise<Conversation[]> {
    return this.conversationRepository
      .createQueryBuilder('conversation')
      .innerJoin('conversation.dream', 'dream', 'dream.deletedAt IS NULL')
      .where('conversation.dreamId = :dreamId', { dreamId })
      .andWhere('conversation.userId = :userId', { userId })
      .andWhere('conversation.deletedAt IS NULL')
      .orderBy('conversation.createdAt', 'DESC')
      .getMany();
  }

  async getMessages(conversationId: string, userId: string): Promise<Message[]> {
    await this.findOwnedConversation(conversationId, userId);
    return this.messageRepository.find({
      where: { conversationId },
      order: { createdAt: 'ASC' },
      select: [
        'id',
        'conversationId',
        'role',
        'content',
        'toolName',
        'toolCallId',
        'sources',
        'tokenCount',
        'createdAt',
      ],
    });
  }

  /**
   * 查询指定 Tool 的消息记录（供 AgentService 回写象征等后置任务使用）
   */
  async findToolMessages(
    conversationId: string,
    toolName: string,
  ): Promise<Message[]> {
    return this.messageRepository.find({
      where: { conversationId, role: 'tool', toolName },
      order: { createdAt: 'ASC' },
      select: ['id', 'content'],
    });
  }

  async createUserMessage(
    conversationId: string,
    content: string,
  ): Promise<Message> {
    return this.saveMessage({
      conversationId,
      role: 'user',
      content,
      toolName: null,
      toolCallId: null,
      sources: null,
      tokenCount: null,
    });
  }

  async createAssistantMessage(
    conversationId: string,
    content: string,
    tokenCount: number | null,
  ): Promise<Message> {
    return this.saveMessage({
      conversationId,
      role: 'assistant',
      content,
      toolName: null,
      toolCallId: null,
      sources: null,
      tokenCount,
    });
  }

  async createToolMessage(params: {
    conversationId: string;
    toolName: string;
    toolCallId: string;
    content: string;
    sources?: Record<string, unknown>[];
  }): Promise<Message> {
    return this.saveMessage({
      conversationId: params.conversationId,
      role: 'tool',
      content: params.content,
      toolName: params.toolName,
      toolCallId: params.toolCallId,
      sources: params.sources ?? null,
      tokenCount: null,
    });
  }

  private async saveMessage(data: {
    conversationId: string;
    role: 'user' | 'assistant' | 'tool';
    content: string;
    toolName: string | null;
    toolCallId: string | null;
    sources: Record<string, unknown>[] | null;
    tokenCount: number | null;
  }): Promise<Message> {
    // 自动填充冗余的 dreamId，避免搜索时多级 JOIN
    const conversation = await this.conversationRepository.findOne({
      where: { id: data.conversationId },
      select: ['id', 'dreamId'],
    });
    const message = this.messageRepository.create({
      ...data,
      dreamId: conversation?.dreamId ?? null,
    });
    const saved = await this.messageRepository.save(message);
    this.logger.debug(
      `消息保存成功: conversationId=${saved.conversationId}, role=${saved.role}`,
    );
    return saved;
  }
}

