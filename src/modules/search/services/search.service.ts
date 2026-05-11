import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Dream } from '../../dream/entities/dream.entity';
import type {
  SearchQueryDto,
  SearchResult,
  SearchResultItem,
} from '../dto/search.dto';

/**
 * 全文搜索服务
 *
 * 使用 pg_trgm + GIN trigram 索引实现中文子串搜索。
 * 搜索范围：梦境标题/内容 + assistant 消息内容。
 * 结果以梦境为粒度返回，消息命中时通过冗余 dreamId 关联。
 *
 * 为什么用 pg_trgm 而非 tsvector？
 * - tsvector 的 simple 分词器按空格分词，中文无空格导致搜不到子串
 * - pg_trgm 基于三字符组匹配，天然支持中文子串搜索
 */
@Injectable()
export class SearchService {
  private readonly logger = new Logger(SearchService.name);

  constructor(
    @InjectRepository(Dream)
    private readonly dreamRepo: Repository<Dream>,
  ) {}

  /**
   * 全文搜索梦境
   *
   * 在数据库层合并 dreams / messages 命中并分页，避免内存截断导致分页失真。
   */
  async search(userId: string, query: SearchQueryDto): Promise<SearchResult> {
    const { page = 1, pageSize = 10 } = query;
    const keyword = query.keyword?.trim();
    const dreamDate = query.dreamDate?.trim();

    if (!keyword && !dreamDate) {
      throw new BadRequestException('请至少提供 keyword 或 dreamDate');
    }

    const { matchedSql, params } = this.buildMatchedDreamsQuery(
      userId,
      keyword,
      dreamDate,
    );
    const offset = (page - 1) * pageSize;

    this.logger.log(
      `搜索: userId=${userId}, keyword="${keyword ?? ''}", dreamDate=${dreamDate ?? '-'}, page=${page}`,
    );

    const totalResult = await this.dreamRepo.query(
      `
      WITH matched AS (
        ${matchedSql}
      ),
      dedup AS (
        SELECT id, MIN(priority) AS priority
        FROM matched
        GROUP BY id
      )
      SELECT COUNT(*)::int AS count
      FROM dedup
      `,
      params,
    );

    const itemsResult = await this.dreamRepo.query(
      `
      WITH matched AS (
        ${matchedSql}
      ),
      dedup AS (
        SELECT id, MIN(priority) AS priority
        FROM matched
        GROUP BY id
      )
      SELECT
        d.id AS id,
        d.title AS title,
        d.content AS content,
        d."emotionTags" AS "emotionTags",
        d."dreamDate" AS "dreamDate",
        d."createdAt" AS "createdAt",
        dedup.priority AS priority
      FROM dedup
      INNER JOIN dreams d ON d.id = dedup.id
      ORDER BY d."createdAt" DESC
      LIMIT $${params.length + 1}
      OFFSET $${params.length + 2}
      `,
      [...params, pageSize, offset],
    );

    const total = Number(totalResult[0]?.count ?? 0);
    const items = itemsResult.map(
      (row: {
        id: string;
        title: string;
        content: string;
        emotionTags: string[] | string | null;
        dreamDate: string | null;
        createdAt: Date;
        priority: number | string;
      }) =>
        ({
          id: row.id,
          title: row.title,
          contentPreview: row.content.substring(0, 200),
          emotionTags: this.parseTextArray(row.emotionTags),
          dreamDate: row.dreamDate,
          createdAt: row.createdAt,
          matchSource: Number(row.priority) === 1 ? 'dream' : 'message',
        }) satisfies SearchResultItem,
    );

    this.logger.log(`搜索完成: total=${total}, returned=${items.length}`);

    return { items, total, page, pageSize };
  }

  /**
   * 构建“命中梦境 ID”查询：
   * - dreams 本身命中优先级为 1
   * - assistant message 命中优先级为 2
   * - 最终通过 MIN(priority) 去重并保留更直接的命中来源
   */
  private buildMatchedDreamsQuery(
    userId: string,
    keyword?: string,
    dreamDate?: string,
  ): { matchedSql: string; params: Array<string | number> } {
    const params: Array<string | number> = [userId];
    let paramIndex = 2;

    const dreamConditions = ['d."userId" = $1', 'd."deletedAt" IS NULL'];
    if (dreamDate) {
      dreamConditions.push(`d."dreamDate" = $${paramIndex++}::date`);
      params.push(dreamDate);
    }
    if (keyword) {
      const escapedKeyword = keyword.replace(/[%_\\]/g, '\\$&');
      const likePattern = `%${escapedKeyword}%`;
      dreamConditions.push(
        `(d.title ILIKE $${paramIndex} ESCAPE '\\' OR d.content ILIKE $${paramIndex} ESCAPE '\\')`,
      );
      params.push(likePattern);
      paramIndex++;
    }

    const parts = [
      `
      SELECT d.id AS id, 1 AS priority
      FROM dreams d
      WHERE ${dreamConditions.join(' AND ')}
      `,
    ];

    if (keyword) {
      const messageConditions = [
        'm."dreamId" IS NOT NULL',
        `m.role = 'assistant'`,
        'm."deletedAt" IS NULL',
        'd."userId" = $1',
        'd."deletedAt" IS NULL',
      ];
      if (dreamDate) {
        messageConditions.push(`d."dreamDate" = $${paramIndex++}::date`);
        params.push(dreamDate);
      }

      const escapedKeyword = keyword.replace(/[%_\\]/g, '\\$&');
      const likePattern = `%${escapedKeyword}%`;
      messageConditions.push(`m.content ILIKE $${paramIndex} ESCAPE '\\'`);
      params.push(likePattern);
      paramIndex++;

      parts.push(`
        SELECT d.id AS id, 2 AS priority
        FROM messages m
        INNER JOIN dreams d ON d.id = m."dreamId"
        WHERE ${messageConditions.join(' AND ')}
      `);
    }

    return {
      matchedSql: parts.join(' UNION ALL '),
      params,
    };
  }

  /**
   * 解析 PostgreSQL text[] 类型
   *
   * getRawMany 不经过 TypeORM 实体转换，text[] 可能返回字符串 "{焦虑,好奇}" 而非数组。
   */
  private parseTextArray(value: string[] | string | null): string[] {
    if (Array.isArray(value)) return value;
    if (typeof value === 'string' && value.startsWith('{') && value.endsWith('}')) {
      return value.slice(1, -1).split(',').filter(Boolean);
    }
    return [];
  }
}
