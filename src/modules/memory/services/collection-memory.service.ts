import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, IsNull, MoreThanOrEqual, Repository } from 'typeorm';
import { UserMemoryItem } from '../entities/user-memory-item.entity';
import { CreateMemoryItemDto } from '../dto/create-memory-item.dto';
import { ListMemoryItemsDto } from '../dto/list-memory-items.dto';
import { MemoryItemResponseDto } from '../dto/memory-item-response.dto';
import { EmbeddingService } from '../../ai/services/embedding.service';
import { ContextCacheService } from './context-cache.service';

interface MemorySearchDetailResult {
  items: UserMemoryItem[];
  textHits: number;
  vectorHits: number;
}

@Injectable()
export class CollectionMemoryService {
  private readonly logger = new Logger(CollectionMemoryService.name);

  constructor(
    @InjectRepository(UserMemoryItem)
    private readonly userMemoryRepository: Repository<UserMemoryItem>,
    private readonly embeddingService: EmbeddingService,
    private readonly contextCacheService: ContextCacheService,
  ) {}

  async createMemoryItem(
    userId: string,
    dto: CreateMemoryItemDto,
  ): Promise<MemoryItemResponseDto> {
    const embedding = await this.safeEmbed(`${dto.title ?? ''}\n${dto.content}`);

    const entity = this.userMemoryRepository.create({
      userId,
      memoryType: dto.memoryType,
      status: 'active',
      title: dto.title ?? null,
      content: dto.content,
      jsonPayload: dto.jsonPayload ?? {},
      confidence: (dto.confidence ?? 0.7).toFixed(3),
      sourceMessageId: dto.sourceMessageId ?? null,
      sourceConversationId: dto.sourceConversationId ?? null,
      validFrom: dto.validFrom ? new Date(dto.validFrom) : null,
      validTo: dto.validTo ? new Date(dto.validTo) : null,
      embedding: embedding ? `[${embedding.join(',')}]` : null,
      tsvector: null,
      lastAccessedAt: null,
    });

    const saved = await this.userMemoryRepository.save(entity);
    await this.refreshSearchVector(saved.id);
    await this.contextCacheService.invalidateByUser(userId);
    if (dto.sourceConversationId) {
      await this.contextCacheService.invalidateByConversation(
        dto.sourceConversationId,
      );
    }
    return this.toResponseDto(saved);
  }

  async listMemoryItems(
    userId: string,
    filters: ListMemoryItemsDto,
  ): Promise<MemoryItemResponseDto[]> {
    const where: FindOptionsWhere<UserMemoryItem> = { userId };
    if (filters.memoryType) {
      where.memoryType = filters.memoryType;
    }
    if (filters.status) {
      where.status = filters.status;
    }

    const items = await this.userMemoryRepository.find({
      where,
      order: { updatedAt: 'DESC' },
      take: filters.limit ?? 20,
    });

    return items.map((item) => this.toResponseDto(item));
  }

  async searchMemory(
    userId: string,
    query: string,
    limit = 5,
  ): Promise<UserMemoryItem[]> {
    const result = await this.searchMemoryDetailed(userId, query, limit);
    return result.items;
  }

  async searchMemoryDetailed(
    userId: string,
    query: string,
    limit = 5,
  ): Promise<MemorySearchDetailResult> {
    const normalized = query.trim();
    if (normalized.length === 0) {
      return {
        items: await this.getActiveItems(userId, limit),
        textHits: 0,
        vectorHits: 0,
      };
    }

    const textResults = await this.searchMemoryByText(userId, normalized, limit);
    if (textResults.length >= limit) {
      this.logger.debug(
        `长期记忆文本命中充足: userId=${userId}, query="${normalized}", textHits=${textResults.length}`,
      );
      return {
        items: textResults,
        textHits: textResults.length,
        vectorHits: 0,
      };
    }

    const vectorResults = await this.searchMemoryByVector(
      userId,
      normalized,
      limit,
      textResults.map((item) => item.id),
    );

    const merged = [...textResults];
    for (const item of vectorResults) {
      if (!merged.some((existing) => existing.id === item.id)) {
        merged.push(item);
      }
      if (merged.length >= limit) {
        break;
      }
    }

    this.logger.debug(
      `长期记忆检索完成: userId=${userId}, query="${normalized}", textHits=${textResults.length}, vectorHits=${vectorResults.length}, merged=${merged.length}`,
    );
    return {
      items: merged,
      textHits: textResults.length,
      vectorHits: vectorResults.length,
    };
  }

  async getActiveItems(userId: string, limit = 20): Promise<UserMemoryItem[]> {
    return this.userMemoryRepository.find({
      where: [
        { userId, status: 'active', validTo: IsNull() },
        { userId, status: 'active', validTo: MoreThanOrEqual(new Date()) },
      ],
      order: { updatedAt: 'DESC' },
      take: limit,
    });
  }

  private async searchMemoryByText(
    userId: string,
    query: string,
    limit: number,
  ): Promise<UserMemoryItem[]> {
    const keywordResults = await this.searchMemoryByKeyword(userId, query, limit);
    const tsVectorResults = await this.searchMemoryByTsVector(
      userId,
      query,
      limit,
      keywordResults.map((item) => item.id),
    );

    return this.mergeUniqueMemoryItems([...keywordResults, ...tsVectorResults], limit);
  }

  private async searchMemoryByKeyword(
    userId: string,
    query: string,
    limit: number,
  ): Promise<UserMemoryItem[]> {
    const escapedKeyword = query.replace(/[%_\\]/g, '\\$&');
    const likePattern = `%${escapedKeyword}%`;

    return this.userMemoryRepository
      .createQueryBuilder('memory')
      .where('memory.userId = :userId', { userId })
      .andWhere('memory.status = :status', { status: 'active' })
      .andWhere('(memory.validTo IS NULL OR memory.validTo >= NOW())')
      .andWhere(
        `(memory.content ILIKE :likePattern ESCAPE '\\'
          OR memory.title ILIKE :likePattern ESCAPE '\\'
          OR CAST(memory.jsonPayload AS text) ILIKE :likePattern ESCAPE '\\')`,
        { likePattern },
      )
      .addSelect(
        `similarity(
          COALESCE(memory.title, '') || ' ' || memory.content || ' ' || COALESCE(CAST(memory.jsonPayload AS text), ''),
          :similarityQuery
        )`,
        'similarityScore',
      )
      .setParameter('similarityQuery', query)
      .orderBy('similarityScore', 'DESC')
      .addOrderBy('memory.updatedAt', 'DESC')
      .limit(limit)
      .getMany();
  }

  private async searchMemoryByTsVector(
    userId: string,
    query: string,
    limit: number,
    excludeIds: string[],
  ): Promise<UserMemoryItem[]> {
    const normalized = query.trim();
    if (normalized.length < 2) {
      return [];
    }

    let qb = this.userMemoryRepository
      .createQueryBuilder('memory')
      .where('memory.userId = :userId', { userId })
      .andWhere('memory.status = :status', { status: 'active' })
      .andWhere('(memory.validTo IS NULL OR memory.validTo >= NOW())')
      .andWhere('memory.tsvector IS NOT NULL')
      .andWhere(`memory.tsvector @@ websearch_to_tsquery('simple', :query)`, {
        query: normalized,
      })
      .addSelect(
        `ts_rank_cd(memory.tsvector, websearch_to_tsquery('simple', :query))`,
        'textRank',
      )
      .orderBy('textRank', 'DESC')
      .addOrderBy('memory.updatedAt', 'DESC')
      .limit(limit);

    if (excludeIds.length > 0) {
      qb = qb.andWhere('memory.id NOT IN (:...excludeIds)', { excludeIds });
    }

    const results = await qb.getRawAndEntities();
    return results.entities;
  }

  private async searchMemoryByVector(
    userId: string,
    query: string,
    limit: number,
    excludeIds: string[],
  ): Promise<UserMemoryItem[]> {
    const queryEmbedding = await this.safeEmbed(query);
    if (!queryEmbedding) {
      return [];
    }

    const queryVector = `[${queryEmbedding.join(',')}]`;
    let qb = this.userMemoryRepository
      .createQueryBuilder('memory')
      .where('memory.userId = :userId', { userId })
      .andWhere('memory.status = :status', { status: 'active' })
      .andWhere('(memory.validTo IS NULL OR memory.validTo >= NOW())')
      .andWhere('memory.embedding IS NOT NULL')
      .addSelect(`1 - (memory.embedding <=> :vector::vector)`, 'score')
      .setParameters({ vector: queryVector })
      .orderBy('score', 'DESC')
      .limit(limit);

    if (excludeIds.length > 0) {
      qb = qb.andWhere('memory.id NOT IN (:...excludeIds)', { excludeIds });
    }

    const results = await qb.getRawAndEntities();
    return results.entities;
  }

  private async safeEmbed(text: string): Promise<number[] | null> {
    const normalized = text.trim();
    if (normalized.length === 0) {
      return null;
    }

    try {
      return await this.embeddingService.embedOne(normalized);
    } catch (error) {
      this.logger.warn(
        `长期记忆 Embedding 失败: error=${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async refreshSearchVector(memoryItemId: string): Promise<void> {
    await this.userMemoryRepository.query(
      `
      UPDATE user_memory_items
      SET tsvector = to_tsvector(
        'simple',
        COALESCE(title, '') || ' ' || content || ' ' || COALESCE(CAST("jsonPayload" AS text), '')
      )
      WHERE id = $1
      `,
      [memoryItemId],
    );
  }

  private mergeUniqueMemoryItems(
    items: UserMemoryItem[],
    limit: number,
  ): UserMemoryItem[] {
    const merged: UserMemoryItem[] = [];
    for (const item of items) {
      if (!merged.some((existing) => existing.id === item.id)) {
        merged.push(item);
      }
      if (merged.length >= limit) {
        break;
      }
    }
    return merged;
  }

  private toResponseDto(item: UserMemoryItem): MemoryItemResponseDto {
    return {
      id: item.id,
      userId: item.userId,
      memoryType: item.memoryType,
      status: item.status,
      title: item.title,
      content: item.content,
      jsonPayload: item.jsonPayload,
      confidence: Number(item.confidence),
      sourceMessageId: item.sourceMessageId,
      sourceConversationId: item.sourceConversationId,
      validFrom: item.validFrom,
      validTo: item.validTo,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }
}
