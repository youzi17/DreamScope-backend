import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Repository } from 'typeorm';
import { UserMediaMemory } from '../entities/user-media-memory.entity';
import { CreateMediaMemoryDto } from '../dto/create-media-memory.dto';
import { ListMediaMemoriesDto } from '../dto/list-media-memories.dto';
import { MediaMemoryResponseDto } from '../dto/media-memory-response.dto';
import { EmbeddingService } from '../../ai/services/embedding.service';
import { ContextCacheService } from './context-cache.service';

interface MediaSearchDetailResult {
  items: UserMediaMemory[];
  textHits: number;
  vectorHits: number;
}

@Injectable()
export class MediaMemoryService {
  private readonly logger = new Logger(MediaMemoryService.name);

  constructor(
    @InjectRepository(UserMediaMemory)
    private readonly userMediaMemoryRepository: Repository<UserMediaMemory>,
    private readonly embeddingService: EmbeddingService,
    private readonly contextCacheService: ContextCacheService,
  ) {}

  async createMediaMemory(
    userId: string,
    dto: CreateMediaMemoryDto,
  ): Promise<MediaMemoryResponseDto> {
    const embedding = await this.safeEmbed(
      [dto.caption, dto.relationText, dto.ocrText].filter(Boolean).join('\n'),
    );

    const entity = this.userMediaMemoryRepository.create({
      userId,
      conversationId: dto.conversationId ?? null,
      messageId: dto.messageId ?? null,
      mediaType: dto.mediaType,
      ossUrl: dto.ossUrl,
      caption: dto.caption ?? null,
      relationText: dto.relationText ?? null,
      ocrText: dto.ocrText ?? null,
      tagsJson: dto.tagsJson ?? [],
      embedding: embedding ? `[${embedding.join(',')}]` : null,
      tsvector: null,
    });

    const saved = await this.userMediaMemoryRepository.save(entity);
    await this.refreshSearchVector(saved.id);
    await this.contextCacheService.invalidateByUser(userId);
    if (dto.conversationId) {
      await this.contextCacheService.invalidateByConversation(
        dto.conversationId,
      );
    }
    return this.toResponseDto(saved);
  }

  async listMediaMemories(
    userId: string,
    filters: ListMediaMemoriesDto,
  ): Promise<MediaMemoryResponseDto[]> {
    const where: FindOptionsWhere<UserMediaMemory> = { userId };
    if (filters.mediaType) {
      where.mediaType = filters.mediaType;
    }

    const items = await this.userMediaMemoryRepository.find({
      where,
      order: { createdAt: 'DESC' },
      take: filters.limit ?? 20,
    });

    return items.map((item) => this.toResponseDto(item));
  }

  async searchMediaMemories(
    userId: string,
    query: string,
    limit = 3,
  ): Promise<UserMediaMemory[]> {
    const result = await this.searchMediaMemoriesDetailed(userId, query, limit);
    return result.items;
  }

  async searchMediaMemoriesDetailed(
    userId: string,
    query: string,
    limit = 3,
  ): Promise<MediaSearchDetailResult> {
    const normalized = query.trim();
    if (normalized.length === 0) {
      return {
        items: await this.findRecentByUser(userId, limit),
        textHits: 0,
        vectorHits: 0,
      };
    }

    const textResults = await this.searchMediaByText(userId, normalized, limit);
    if (textResults.length >= limit) {
      this.logger.debug(
        `媒体记忆文本命中充足: userId=${userId}, query="${normalized}", textHits=${textResults.length}`,
      );
      return {
        items: textResults,
        textHits: textResults.length,
        vectorHits: 0,
      };
    }

    const vectorResults = await this.searchMediaByVector(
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
      `媒体记忆检索完成: userId=${userId}, query="${normalized}", textHits=${textResults.length}, vectorHits=${vectorResults.length}, merged=${merged.length}`,
    );
    return {
      items: merged,
      textHits: textResults.length,
      vectorHits: vectorResults.length,
    };
  }

  private async searchMediaByText(
    userId: string,
    query: string,
    limit: number,
  ): Promise<UserMediaMemory[]> {
    const keywordResults = await this.searchMediaByKeyword(userId, query, limit);
    const tsVectorResults = await this.searchMediaByTsVector(
      userId,
      query,
      limit,
      keywordResults.map((item) => item.id),
    );

    return this.mergeUniqueMediaItems([...keywordResults, ...tsVectorResults], limit);
  }

  private async searchMediaByKeyword(
    userId: string,
    query: string,
    limit: number,
  ): Promise<UserMediaMemory[]> {
    const escapedKeyword = query.replace(/[%_\\]/g, '\\$&');
    const likePattern = `%${escapedKeyword}%`;

    return this.userMediaMemoryRepository
      .createQueryBuilder('media')
      .where('media.userId = :userId', { userId })
      .andWhere(
        `(media.caption ILIKE :likePattern ESCAPE '\\'
          OR media."relationText" ILIKE :likePattern ESCAPE '\\'
          OR media."ocrText" ILIKE :likePattern ESCAPE '\\')`,
        { likePattern },
      )
      .addSelect(
        `similarity(
          COALESCE(media.caption, '') || ' ' || COALESCE(media."relationText", '') || ' ' || COALESCE(media."ocrText", ''),
          :similarityQuery
        )`,
        'similarityScore',
      )
      .setParameter('similarityQuery', query)
      .orderBy('similarityScore', 'DESC')
      .addOrderBy('media.createdAt', 'DESC')
      .limit(limit)
      .getMany();
  }

  private async searchMediaByTsVector(
    userId: string,
    query: string,
    limit: number,
    excludeIds: string[],
  ): Promise<UserMediaMemory[]> {
    const normalized = query.trim();
    if (normalized.length < 2) {
      return [];
    }

    let qb = this.userMediaMemoryRepository
      .createQueryBuilder('media')
      .where('media.userId = :userId', { userId })
      .andWhere('media.tsvector IS NOT NULL')
      .andWhere(`media.tsvector @@ websearch_to_tsquery('simple', :query)`, {
        query: normalized,
      })
      .addSelect(
        `ts_rank_cd(media.tsvector, websearch_to_tsquery('simple', :query))`,
        'textRank',
      )
      .orderBy('textRank', 'DESC')
      .addOrderBy('media.createdAt', 'DESC')
      .limit(limit);

    if (excludeIds.length > 0) {
      qb = qb.andWhere('media.id NOT IN (:...excludeIds)', { excludeIds });
    }

    const results = await qb.getRawAndEntities();
    return results.entities;
  }

  private async searchMediaByVector(
    userId: string,
    query: string,
    limit: number,
    excludeIds: string[],
  ): Promise<UserMediaMemory[]> {
    const queryEmbedding = await this.safeEmbed(query);
    if (!queryEmbedding) {
      return [];
    }

    const queryVector = `[${queryEmbedding.join(',')}]`;
    let qb = this.userMediaMemoryRepository
      .createQueryBuilder('media')
      .where('media.userId = :userId', { userId })
      .andWhere('media.embedding IS NOT NULL')
      .addSelect(`1 - (media.embedding <=> :vector::vector)`, 'score')
      .setParameters({ vector: queryVector })
      .orderBy('score', 'DESC')
      .limit(limit);

    if (excludeIds.length > 0) {
      qb = qb.andWhere('media.id NOT IN (:...excludeIds)', { excludeIds });
    }

    const results = await qb.getRawAndEntities();
    return results.entities;
  }

  async findRecentByUser(userId: string, limit = 10): Promise<UserMediaMemory[]> {
    return this.userMediaMemoryRepository.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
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
        `媒体记忆 Embedding 失败: error=${error instanceof Error ? error.message : String(error)}`,
      );
      return null;
    }
  }

  private async refreshSearchVector(mediaMemoryId: string): Promise<void> {
    await this.userMediaMemoryRepository.query(
      `
      UPDATE user_media_memories
      SET tsvector = to_tsvector(
        'simple',
        COALESCE(caption, '') || ' ' || COALESCE("relationText", '') || ' ' || COALESCE("ocrText", '')
      )
      WHERE id = $1
      `,
      [mediaMemoryId],
    );
  }

  private mergeUniqueMediaItems(
    items: UserMediaMemory[],
    limit: number,
  ): UserMediaMemory[] {
    const merged: UserMediaMemory[] = [];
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

  private toResponseDto(item: UserMediaMemory): MediaMemoryResponseDto {
    return {
      id: item.id,
      userId: item.userId,
      conversationId: item.conversationId,
      messageId: item.messageId,
      mediaType: item.mediaType,
      ossUrl: item.ossUrl,
      caption: item.caption,
      relationText: item.relationText,
      ocrText: item.ocrText,
      tagsJson: item.tagsJson,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }
}
