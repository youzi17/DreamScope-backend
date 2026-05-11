import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'crypto';
import Redis from 'ioredis';
import { RetrievedContextBundle } from './context-retrieval.service';
import { QueryRouteResult } from './query-router.service';

interface CacheEntry {
  expiresAt: number;
  userId: string;
  conversationId: string | null;
  value: CachedContextPayload;
}

export interface CachedContextPayload {
  bundle: RetrievedContextBundle;
  route: QueryRouteResult;
  retrievalLatencyMs: number;
}

@Injectable()
export class ContextCacheService implements OnModuleDestroy {
  private readonly logger = new Logger(ContextCacheService.name);
  private readonly namespace = 'memory-context';
  private readonly store = new Map<string, CacheEntry>();
  private readonly userKeyIndex = new Map<string, Set<string>>();
  private readonly conversationKeyIndex = new Map<string, Set<string>>();

  // 通过 ConfigService 读取配置，与项目其他模块保持一致
  private readonly ttlMs: number;
  private readonly configuredBackend: string;
  private readonly redisUrl: string;
  private readonly preferRedis: boolean;
  private readonly redis: Redis | null;

  private redisReady = false;
  private redisWarningEmitted = false;
  private hitCount = 0;
  private missCount = 0;
  private setCount = 0;
  private invalidationCount = 0;
  private expiredCount = 0;

  constructor(private readonly configService: ConfigService) {
    this.ttlMs = Number(
      this.configService.get<string>('MEMORY_CONTEXT_CACHE_TTL_MS', String(2 * 60 * 1000)),
    );
    this.configuredBackend =
      this.configService.get<string>('MEMORY_CONTEXT_CACHE_BACKEND', 'memory').toLowerCase();
    this.redisUrl = this.configService.get<string>('REDIS_URL', '').trim();
    this.preferRedis =
      this.configuredBackend === 'redis' ||
      (this.configuredBackend === 'auto' && this.redisUrl.length > 0);
    this.redis =
      this.preferRedis && this.redisUrl.length > 0
        ? new Redis(this.redisUrl, {
            lazyConnect: true,
            maxRetriesPerRequest: 1,
            enableOfflineQueue: false,
          })
        : null;

    if (this.redis) {
      this.redis.on('ready', () => {
        this.redisReady = true;
        this.redisWarningEmitted = false;
        this.logger.log('记忆上下文缓存已连接 Redis');
      });
      this.redis.on('end', () => {
        this.redisReady = false;
      });
      this.redis.on('error', (error) => {
        this.redisReady = false;
        if (!this.redisWarningEmitted) {
          this.redisWarningEmitted = true;
          this.logger.warn(
            `Redis 缓存不可用，回退到进程内缓存: ${error.message}`,
          );
        }
      });
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.redis) {
      await this.redis.quit().catch(() => undefined);
    }
  }

  buildKey(params: {
    userId: string;
    conversationId?: string;
    query: string;
    recentMessagesSignature: string;
  }): string {
    return JSON.stringify({
      userId: params.userId,
      conversationId: params.conversationId ?? null,
      query: params.query.trim().toLowerCase(),
      recentMessagesSignature: params.recentMessagesSignature,
    });
  }

  buildRecentMessagesSignature(
    messages: Array<{
      id?: string;
      role: string;
      content: string;
      createdAt?: Date;
    }>,
  ): string {
    const raw = messages
      .slice(-8)
      .map((message) => [
        message.id ?? '-',
        message.role,
        message.createdAt?.toISOString() ?? '-',
        message.content.replace(/\s+/g, ' ').trim().slice(0, 160),
      ])
      .flat()
      .join('|');

    return createHash('sha1').update(raw).digest('hex');
  }

  async get(key: string): Promise<CachedContextPayload | null> {
    const redis = await this.getRedisClient();
    if (redis) {
      try {
        const raw = await redis.get(this.toRedisEntryKey(key));
        if (!raw) {
          this.missCount += 1;
          return null;
        }
        this.hitCount += 1;
        return JSON.parse(raw) as CachedContextPayload;
      } catch (error) {
        this.logRedisFallback(error);
      }
    }

    return this.getFromMemory(key);
  }

  async set(
    key: string,
    value: CachedContextPayload,
    params: { userId: string; conversationId?: string },
  ): Promise<void> {
    const redis = await this.getRedisClient();
    if (redis) {
      try {
        const entryKey = this.toRedisEntryKey(key);
        const pipeline = redis.multi();
        pipeline.set(entryKey, JSON.stringify(value), 'PX', this.ttlMs);
        pipeline.sadd(this.toRedisAllKeysSet(), entryKey);
        pipeline.sadd(this.toRedisUserSet(params.userId), entryKey);
        if (params.conversationId) {
          pipeline.sadd(
            this.toRedisConversationSet(params.conversationId),
            entryKey,
          );
        }
        await pipeline.exec();
        this.setCount += 1;
        return;
      } catch (error) {
        this.logRedisFallback(error);
      }
    }

    this.setInMemory(key, value, params);
  }

  async invalidateByUser(userId: string): Promise<number> {
    const redis = await this.getRedisClient();
    if (redis) {
      try {
        const entryKeys = await this.cleanupRedisEntries(
          await redis.smembers(this.toRedisUserSet(userId)),
        );
        if (entryKeys.length === 0) {
          return 0;
        }

        const pipeline = redis.multi();
        for (const entryKey of entryKeys) {
          pipeline.del(entryKey);
          pipeline.srem(this.toRedisAllKeysSet(), entryKey);
        }
        pipeline.del(this.toRedisUserSet(userId));
        await pipeline.exec();

        this.invalidationCount += entryKeys.length;
        return entryKeys.length;
      } catch (error) {
        this.logRedisFallback(error);
      }
    }

    return this.invalidateIndexedKeys(this.userKeyIndex, userId);
  }

  async invalidateByConversation(conversationId: string): Promise<number> {
    const redis = await this.getRedisClient();
    if (redis) {
      try {
        const entryKeys = await this.cleanupRedisEntries(
          await redis.smembers(this.toRedisConversationSet(conversationId)),
        );
        if (entryKeys.length === 0) {
          return 0;
        }

        const pipeline = redis.multi();
        for (const entryKey of entryKeys) {
          pipeline.del(entryKey);
          pipeline.srem(this.toRedisAllKeysSet(), entryKey);
        }
        pipeline.del(this.toRedisConversationSet(conversationId));
        await pipeline.exec();

        this.invalidationCount += entryKeys.length;
        return entryKeys.length;
      } catch (error) {
        this.logRedisFallback(error);
      }
    }

    return this.invalidateIndexedKeys(this.conversationKeyIndex, conversationId);
  }

  async clear(): Promise<number> {
    const redis = await this.getRedisClient();
    if (redis) {
      try {
        const entryKeys = await this.cleanupRedisEntries(
          await redis.smembers(this.toRedisAllKeysSet()),
        );
        if (entryKeys.length === 0) {
          return 0;
        }

        const pipeline = redis.multi();
        for (const entryKey of entryKeys) {
          pipeline.del(entryKey);
        }
        pipeline.del(this.toRedisAllKeysSet());
        await pipeline.exec();

        this.invalidationCount += entryKeys.length;
        return entryKeys.length;
      } catch (error) {
        this.logRedisFallback(error);
      }
    }

    const cleared = this.store.size;
    this.store.clear();
    this.userKeyIndex.clear();
    this.conversationKeyIndex.clear();
    this.invalidationCount += cleared;
    return cleared;
  }

  async stats(): Promise<{
    backend: 'memory' | 'redis';
    redisConfigured: boolean;
    redisReady: boolean;
    size: number;
    ttlMs: number;
    hitCount: number;
    missCount: number;
    hitRate: number;
    setCount: number;
    invalidationCount: number;
    expiredCount: number;
  }> {
    const redis = await this.getRedisClient();
    const totalReads = this.hitCount + this.missCount;

    if (redis) {
      const entryKeys = await this.cleanupRedisEntries(
        await redis.smembers(this.toRedisAllKeysSet()),
      );
      return {
        backend: 'redis',
        redisConfigured: true,
        redisReady: this.redisReady,
        size: entryKeys.length,
        ttlMs: this.ttlMs,
        hitCount: this.hitCount,
        missCount: this.missCount,
        hitRate: totalReads > 0 ? this.hitCount / totalReads : 0,
        setCount: this.setCount,
        invalidationCount: this.invalidationCount,
        expiredCount: this.expiredCount,
      };
    }

    this.cleanupExpired();
    return {
      backend: 'memory',
      redisConfigured: this.redisUrl.length > 0,
      redisReady: false,
      size: this.store.size,
      ttlMs: this.ttlMs,
      hitCount: this.hitCount,
      missCount: this.missCount,
      hitRate: totalReads > 0 ? this.hitCount / totalReads : 0,
      setCount: this.setCount,
      invalidationCount: this.invalidationCount,
      expiredCount: this.expiredCount,
    };
  }

  private async getRedisClient(): Promise<Redis | null> {
    if (!this.redis) {
      return null;
    }

    if (this.redis.status === 'ready') {
      this.redisReady = true;
      return this.redis;
    }

    try {
      if (this.redis.status === 'wait') {
        await this.redis.connect();
      }
      const nextStatus: string = this.redis.status;
      if (nextStatus === 'ready') {
        this.redisReady = true;
        return this.redis;
      }
    } catch (error) {
      this.logRedisFallback(error);
    }

    return null;
  }

  private getFromMemory(key: string): CachedContextPayload | null {
    const entry = this.store.get(key);
    if (!entry) {
      this.missCount += 1;
      return null;
    }
    if (entry.expiresAt < Date.now()) {
      this.removeEntry(key, entry);
      this.expiredCount += 1;
      this.missCount += 1;
      return null;
    }
    this.hitCount += 1;
    return entry.value;
  }

  private setInMemory(
    key: string,
    value: CachedContextPayload,
    params: { userId: string; conversationId?: string },
  ): void {
    const existing = this.store.get(key);
    if (existing) {
      this.removeEntry(key, existing);
    }

    this.store.set(key, {
      value,
      expiresAt: Date.now() + this.ttlMs,
      userId: params.userId,
      conversationId: params.conversationId ?? null,
    });
    this.setCount += 1;
    this.addToIndex(this.userKeyIndex, params.userId, key);
    if (params.conversationId) {
      this.addToIndex(this.conversationKeyIndex, params.conversationId, key);
    }
  }

  private cleanupExpired(): void {
    for (const [key, entry] of this.store.entries()) {
      if (entry.expiresAt < Date.now()) {
        this.removeEntry(key, entry);
        this.expiredCount += 1;
      }
    }
  }

  private async cleanupRedisEntries(entryKeys: string[]): Promise<string[]> {
    const redis = await this.getRedisClient();
    if (!redis || entryKeys.length === 0) {
      return [];
    }

    const existing: string[] = [];
    for (const entryKey of entryKeys) {
      const exists = await redis.exists(entryKey);
      if (exists) {
        existing.push(entryKey);
      } else {
        await redis.srem(this.toRedisAllKeysSet(), entryKey);
        this.expiredCount += 1;
      }
    }

    return existing;
  }

  private invalidateIndexedKeys(
    index: Map<string, Set<string>>,
    indexKey: string,
  ): number {
    const keys = index.get(indexKey);
    if (!keys || keys.size === 0) {
      return 0;
    }

    let removed = 0;
    for (const cacheKey of keys) {
      const entry = this.store.get(cacheKey);
      if (!entry) {
        continue;
      }
      this.removeEntry(cacheKey, entry);
      removed += 1;
    }
    this.invalidationCount += removed;
    return removed;
  }

  private removeEntry(key: string, entry: CacheEntry): void {
    this.store.delete(key);
    this.removeFromIndex(this.userKeyIndex, entry.userId, key);
    if (entry.conversationId) {
      this.removeFromIndex(this.conversationKeyIndex, entry.conversationId, key);
    }
  }

  private addToIndex(
    index: Map<string, Set<string>>,
    indexKey: string,
    cacheKey: string,
  ): void {
    const keys = index.get(indexKey) ?? new Set<string>();
    keys.add(cacheKey);
    index.set(indexKey, keys);
  }

  private removeFromIndex(
    index: Map<string, Set<string>>,
    indexKey: string,
    cacheKey: string,
  ): void {
    const keys = index.get(indexKey);
    if (!keys) {
      return;
    }

    keys.delete(cacheKey);
    if (keys.size === 0) {
      index.delete(indexKey);
    }
  }

  private toRedisEntryKey(key: string): string {
    return `${this.namespace}:entry:${createHash('sha1').update(key).digest('hex')}`;
  }

  private toRedisAllKeysSet(): string {
    return `${this.namespace}:keys`;
  }

  private toRedisUserSet(userId: string): string {
    return `${this.namespace}:user:${userId}`;
  }

  private toRedisConversationSet(conversationId: string): string {
    return `${this.namespace}:conversation:${conversationId}`;
  }

  private logRedisFallback(error: unknown): void {
    this.redisReady = false;
    if (!this.redisWarningEmitted) {
      this.redisWarningEmitted = true;
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Redis 缓存不可用，回退到进程内缓存: ${message}`);
    }
  }
}
