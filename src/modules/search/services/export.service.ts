import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Cron } from '@nestjs/schedule';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as fsSync from 'fs';
import * as path from 'path';
import { Dream } from '../../dream/entities/dream.entity';
import { Conversation } from '../../conversation/entities/conversation.entity';
import { Message } from '../../conversation/entities/message.entity';
import type { ExportResult } from '../dto/export.dto';

/**
 * 导出文件元数据
 *
 * 记录文件所有者和过期时间，用于安全校验和定时清理。
 */
interface ExportFileMeta {
  userId: string;
  filePath: string;
  expiresAt: Date;
}

/**
 * 数据导出服务
 *
 * 安全性设计：
 * - fileId 使用 crypto.randomUUID() 生成，不可预测
 * - 下载时校验 userId 所有权，防止越权访问
 * - 文件 1 小时过期，每 30 分钟清理
 * - 同一用户同时只能有一个导出任务
 */
@Injectable()
export class ExportService {
  private readonly logger = new Logger(ExportService.name);

  /** 导出文件元数据：fileId → meta */
  private readonly fileMeta = new Map<string, ExportFileMeta>();

  /** 用户正在进行的导出任务：userId → fileId */
  private readonly activeExports = new Map<string, string>();

  /** 临时文件目录 */
  private readonly exportDir: string;

  /** 文件过期时间（毫秒） */
  private readonly expiresInMs = 60 * 60 * 1000; // 1 小时

  constructor(
    @InjectRepository(Dream)
    private readonly dreamRepo: Repository<Dream>,
    @InjectRepository(Conversation)
    private readonly conversationRepo: Repository<Conversation>,
    @InjectRepository(Message)
    private readonly messageRepo: Repository<Message>,
  ) {
    this.exportDir = path.join(process.cwd(), 'tmp', 'exports');
    // 确保导出目录存在
    fsSync.mkdirSync(this.exportDir, { recursive: true });
  }

  /**
   * 导出用户数据为 JSON
   *
   * 同一用户同时只能有一个导出任务，重复请求返回已有任务的 fileId。
   */
  async exportJson(userId: string): Promise<ExportResult> {
    // 并发控制：检查是否有进行中的导出
    const existingFileId = this.activeExports.get(userId);
    if (existingFileId) {
      const meta = this.fileMeta.get(existingFileId);
      if (meta && meta.expiresAt > new Date()) {
        this.logger.log(`用户 ${userId} 已有进行中的导出: ${existingFileId}`);
        return { fileId: existingFileId, expiresAt: meta.expiresAt };
      }
      // 已过期，清理
      this.activeExports.delete(userId);
    }

    this.logger.log(`开始导出: userId=${userId}`);

    // 查询用户全部梦境 + 对话 + 消息
    const dreams = await this.dreamRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
    });

    const dreamIds = dreams.map((d) => d.id);

    // 批量查询对话和消息（避免 N+1）
    let conversations: Conversation[] = [];
    let messages: Message[] = [];

    if (dreamIds.length > 0) {
      conversations = await this.conversationRepo
        .createQueryBuilder('c')
        .where('c.dreamId IN (:...dreamIds)', { dreamIds })
        .andWhere('c.deletedAt IS NULL')
        .orderBy('c.createdAt', 'ASC')
        .getMany();

      const conversationIds = conversations.map((c) => c.id);

      if (conversationIds.length > 0) {
        messages = await this.messageRepo
          .createQueryBuilder('m')
          .where('m.conversationId IN (:...conversationIds)', { conversationIds })
          .andWhere('m.deletedAt IS NULL')
          .orderBy('m.createdAt', 'ASC')
          .getMany();
      }
    }

    // 组装导出数据结构
    const messagesByConv = new Map<string, Message[]>();
    for (const msg of messages) {
      const list = messagesByConv.get(msg.conversationId) ?? [];
      list.push(msg);
      messagesByConv.set(msg.conversationId, list);
    }

    const convsByDream = new Map<string, Conversation[]>();
    for (const conv of conversations) {
      const list = convsByDream.get(conv.dreamId) ?? [];
      list.push(conv);
      convsByDream.set(conv.dreamId, list);
    }

    const exportData = {
      exportedAt: new Date().toISOString(),
      totalDreams: dreams.length,
      totalConversations: conversations.length,
      totalMessages: messages.length,
      dreams: dreams.map((dream) => ({
        id: dream.id,
        title: dream.title,
        content: dream.content,
        emotionTags: dream.emotionTags,
        symbols: dream.symbols,
        dreamDate: dream.dreamDate,
        createdAt: dream.createdAt,
        conversations: (convsByDream.get(dream.id) ?? []).map((conv) => ({
          id: conv.id,
          title: conv.title,
          createdAt: conv.createdAt,
          messages: (messagesByConv.get(conv.id) ?? []).map((msg) => ({
            id: msg.id,
            role: msg.role,
            content: msg.content,
            toolName: msg.toolName,
            sources: msg.sources,
            createdAt: msg.createdAt,
          })),
        })),
      })),
    };

    // 写入文件
    const fileId = crypto.randomUUID();
    const filePath = path.join(this.exportDir, `${fileId}.json`);
    const expiresAt = new Date(Date.now() + this.expiresInMs);

    await fs.writeFile(filePath, JSON.stringify(exportData, null, 2), 'utf-8');

    // 记录元数据
    this.fileMeta.set(fileId, { userId, filePath, expiresAt });
    this.activeExports.set(userId, fileId);

    this.logger.log(
      `导出完成: fileId=${fileId}, dreams=${dreams.length}, conversations=${conversations.length}`,
    );

    return { fileId, expiresAt };
  }

  /**
   * 获取导出文件路径（带所有权校验）
   *
   * @throws NotFoundException 文件不存在或已过期
   * @throws NotFoundException userId 不匹配（防止越权）
   */
  getFilePath(fileId: string, userId: string): string {
    const meta = this.fileMeta.get(fileId);

    if (!meta) {
      throw new NotFoundException('导出文件不存在或已过期');
    }

    if (meta.expiresAt < new Date()) {
      this.cleanupFile(fileId);
      throw new NotFoundException('导出文件已过期');
    }

    // 所有权校验：防止通过枚举 fileId 下载他人数据
    if (meta.userId !== userId) {
      throw new NotFoundException('导出文件不存在或已过期');
    }

    return meta.filePath;
  }

  /**
   * 定时清理过期文件
   *
   * 每 30 分钟执行一次，删除已过期的导出文件。
   */
  @Cron('0 */30 * * * *')
  cleanupExpiredFiles(): void {
    const now = new Date();
    let cleaned = 0;

    for (const [fileId, meta] of this.fileMeta.entries()) {
      if (meta.expiresAt < now) {
        this.cleanupFile(fileId);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      this.logger.log(`清理过期导出文件: ${cleaned} 个`);
    }
  }

  private cleanupFile(fileId: string): void {
    const meta = this.fileMeta.get(fileId);
    if (meta) {
      // 删除物理文件（异步，不阻塞）
      fs.unlink(meta.filePath).catch(() => {
        // 文件可能已被手动删除，忽略
      });
      // 清理元数据
      this.fileMeta.delete(fileId);
      this.activeExports.delete(meta.userId);
    }
  }
}
