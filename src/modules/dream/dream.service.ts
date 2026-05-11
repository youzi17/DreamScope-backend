import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, ILike, Repository } from 'typeorm';
import { Dream } from './entities/dream.entity';
import { CreateDreamDto } from './dto/create-dream.dto';
import { UpdateDreamDto } from './dto/update-dream.dto';
import { DreamQueryDto } from './dto/dream-query.dto';
import { Conversation } from '../conversation/entities/conversation.entity';
import { Message } from '../conversation/entities/message.entity';

export interface DreamListResult {
  items: Dream[];
  total: number;
  page: number;
  pageSize: number;
}

@Injectable()
export class DreamService {
  private readonly logger = new Logger(DreamService.name);

  constructor(
    @InjectRepository(Dream)
    private readonly dreamRepository: Repository<Dream>,
    private readonly dataSource: DataSource,
  ) {}

  async create(userId: string, dto: CreateDreamDto): Promise<Dream> {
    const dream = this.dreamRepository.create({
      userId,
      title: dto.title,
      content: dto.content,
      emotionTags: dto.emotionTags ?? [],
      dreamDate: dto.dreamDate ?? null,
      visibility: dto.visibility ?? 'private',
    });

    const saved = await this.dreamRepository.save(dream);
    this.logger.log(`梦境创建成功: dreamId=${saved.id}, userId=${userId}`);
    return saved;
  }

  async findAll(userId: string, query: DreamQueryDto): Promise<DreamListResult> {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 10;
    const keyword = query.keyword?.trim();

    const where = keyword
      ? [
          { userId, title: ILike(`%${keyword}%`) },
          { userId, content: ILike(`%${keyword}%`) },
        ]
      : { userId };

    const [items, total] = await this.dreamRepository.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: (page - 1) * pageSize,
      take: pageSize,
    });

    return {
      items,
      total,
      page,
      pageSize,
    };
  }

  async findOneOwned(id: string, userId: string): Promise<Dream> {
    const dream = await this.dreamRepository.findOne({
      where: { id, userId },
    });

    if (!dream) {
      throw new NotFoundException('梦境不存在');
    }

    return dream;
  }

  async findOneOwnedWithConversations(id: string, userId: string): Promise<Dream> {
    const dream = await this.dreamRepository.findOne({
      where: { id, userId },
      relations: {
        conversations: {
          messages: true,
        },
      },
    });

    if (!dream) {
      throw new NotFoundException('梦境不存在');
    }

    return dream;
  }

  async update(id: string, userId: string, dto: UpdateDreamDto): Promise<Dream> {
    const dream = await this.findOneOwned(id, userId);

    if (dto.title !== undefined) {
      dream.title = dto.title;
    }
    if (dto.content !== undefined) {
      dream.content = dto.content;
    }
    if (dto.emotionTags !== undefined) {
      dream.emotionTags = dto.emotionTags;
    }
    if (dto.dreamDate !== undefined) {
      dream.dreamDate = dto.dreamDate;
    }
    if (dto.visibility !== undefined) {
      dream.visibility = dto.visibility;
    }

    const updated = await this.dreamRepository.save(dream);
    this.logger.log(`梦境更新成功: dreamId=${updated.id}, userId=${userId}`);
    return updated;
  }

  async remove(id: string, userId: string): Promise<void> {
    const dream = await this.findOneOwned(id, userId);
    const deletedAt = new Date();

    await this.dataSource.transaction(async (manager) => {
      dream.deletedAt = deletedAt;
      await manager.save(Dream, dream);

      await manager
        .createQueryBuilder()
        .update(Conversation)
        .set({ deletedAt })
        .where('dreamId = :dreamId', { dreamId: id })
        .andWhere('deletedAt IS NULL')
        .execute();

      await manager
        .createQueryBuilder()
        .update(Message)
        .set({ deletedAt })
        .where('dreamId = :dreamId', { dreamId: id })
        .andWhere('deletedAt IS NULL')
        .execute();
    });

    this.logger.log(`梦境软删除成功: dreamId=${id}, userId=${userId}`);
  }

  /**
   * Agent 解析完成后回写象征列表（冗余字段，供 M6 统计聚合）
   * 失败不阻断主流程，仅记录 warn 日志
   */
  async updateSymbols(dreamId: string, symbols: string[]): Promise<void> {
    try {
      await this.dreamRepository.update(dreamId, { symbols });
      this.logger.log(`象征回写成功: dreamId=${dreamId}, symbols=${symbols.join(',')}`);
    } catch (error) {
      this.logger.warn(
        `象征回写失败: dreamId=${dreamId}, error=${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}



