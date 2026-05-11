import {
  Body,
  Controller,
  Delete,
  Get,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserInfo } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ProfileMemoryService } from './services/profile-memory.service';
import { ResolvedUserProfileDto } from './dto/profile-memory-response.dto';
import { UpdateProfileMemoryDto } from './dto/update-profile-memory.dto';
import { CollectionMemoryService } from './services/collection-memory.service';
import { CreateMemoryItemDto } from './dto/create-memory-item.dto';
import { MemoryItemResponseDto } from './dto/memory-item-response.dto';
import { ListMemoryItemsDto } from './dto/list-memory-items.dto';
import { CreateMediaMemoryDto } from './dto/create-media-memory.dto';
import { MediaMemoryResponseDto } from './dto/media-memory-response.dto';
import { ListMediaMemoriesDto } from './dto/list-media-memories.dto';
import { MediaMemoryService } from './services/media-memory.service';
import { RetrieveContextDto } from './dto/retrieve-context.dto';
import { ContextRetrievalService } from './services/context-retrieval.service';
import { ConversationService } from '../conversation/conversation.service';
import { Message } from '../conversation/entities/message.entity';
import { MemoryMetricsService } from './services/memory-metrics.service';
import { MemoryMetricsQueryDto } from './dto/memory-metrics-query.dto';
import { MemoryTraceQueryDto } from './dto/memory-trace-query.dto';
import { ContextCacheService } from './services/context-cache.service';
import { ClearMemoryCacheDto } from './dto/clear-memory-cache.dto';

@ApiTags('记忆')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users/me/memory')
export class MemoryController {
  constructor(
    private readonly profileMemoryService: ProfileMemoryService,
    private readonly collectionMemoryService: CollectionMemoryService,
    private readonly mediaMemoryService: MediaMemoryService,
    private readonly contextRetrievalService: ContextRetrievalService,
    private readonly conversationService: ConversationService,
    private readonly memoryMetricsService: MemoryMetricsService,
    private readonly contextCacheService: ContextCacheService,
  ) {}

  @Get('profile')
  @ApiOperation({ summary: '获取当前用户的结构化记忆画像' })
  async getProfile(
    @CurrentUser() user: CurrentUserInfo,
  ): Promise<ApiResponse<ResolvedUserProfileDto>> {
    const profile = await this.profileMemoryService.getResolvedProfile(
      user.userId,
    );
    return ApiResponse.ok(profile);
  }

  @Patch('profile')
  @ApiOperation({ summary: '更新当前用户的结构化记忆画像' })
  async updateProfile(
    @CurrentUser() user: CurrentUserInfo,
    @Body() dto: UpdateProfileMemoryDto,
  ): Promise<ApiResponse<ResolvedUserProfileDto>> {
    const profile = await this.profileMemoryService.updateProfile(
      user.userId,
      dto,
    );
    return ApiResponse.ok(profile);
  }

  @Post('items')
  @ApiOperation({ summary: '新增当前用户的长期记忆条目' })
  async createMemoryItem(
    @CurrentUser() user: CurrentUserInfo,
    @Body() dto: CreateMemoryItemDto,
  ): Promise<ApiResponse<MemoryItemResponseDto>> {
    const item = await this.collectionMemoryService.createMemoryItem(
      user.userId,
      dto,
    );
    return ApiResponse.created(item);
  }

  @Get('items')
  @ApiOperation({ summary: '获取当前用户的长期记忆条目列表' })
  async listMemoryItems(
    @CurrentUser() user: CurrentUserInfo,
    @Query() query: ListMemoryItemsDto,
  ): Promise<ApiResponse<MemoryItemResponseDto[]>> {
    const items = await this.collectionMemoryService.listMemoryItems(
      user.userId,
      query,
    );
    return ApiResponse.ok(items);
  }

  @Post('media')
  @ApiOperation({ summary: '新增当前用户的媒体记忆条目' })
  async createMediaMemory(
    @CurrentUser() user: CurrentUserInfo,
    @Body() dto: CreateMediaMemoryDto,
  ): Promise<ApiResponse<MediaMemoryResponseDto>> {
    const item = await this.mediaMemoryService.createMediaMemory(
      user.userId,
      dto,
    );
    return ApiResponse.created(item);
  }

  @Get('media')
  @ApiOperation({ summary: '获取当前用户的媒体记忆条目列表' })
  async listMediaMemories(
    @CurrentUser() user: CurrentUserInfo,
    @Query() query: ListMediaMemoriesDto,
  ): Promise<ApiResponse<MediaMemoryResponseDto[]>> {
    const items = await this.mediaMemoryService.listMediaMemories(
      user.userId,
      query,
    );
    return ApiResponse.ok(items);
  }

  @Post('retrieve')
  @ApiOperation({ summary: '调试用：获取当前用户的上下文检索结果' })
  async retrieveContext(
    @CurrentUser() user: CurrentUserInfo,
    @Body() dto: RetrieveContextDto,
  ): Promise<
    ApiResponse<{
      profileContext: string | null;
      summaryContext: string | null;
      memoryContext: string | null;
      mediaContext: string | null;
      routeLabels: string[];
      routeReasons: string[];
      cacheHit: boolean;
      retrievalLatencyMs: number;
      hitCounts: {
        memoryTextHits: number;
        memoryVectorHits: number;
        mediaTextHits: number;
        mediaVectorHits: number;
      };
      sourceIds: {
        memoryItemIds: string[];
        mediaItemIds: string[];
      };
      contextCharacters: number;
      recentMessagesCount: number;
    }>
  > {
    let recentMessages: Message[] = [];
    if (dto.conversationId) {
      await this.conversationService.findOwnedConversation(
        dto.conversationId,
        user.userId,
      );
      recentMessages = await this.conversationService.getMessages(
        dto.conversationId,
        user.userId,
      );
    }

    const bundle = await this.contextRetrievalService.retrieveForConversation({
      userId: user.userId,
      conversationId: dto.conversationId ?? '',
      query: dto.query,
      recentMessages,
    });

    return ApiResponse.ok({
      profileContext: bundle.profileContext,
      summaryContext: bundle.summaryContext,
      memoryContext: bundle.memoryContext,
      mediaContext: bundle.mediaContext,
      routeLabels: bundle.route.labels,
      routeReasons: bundle.route.reasons,
      cacheHit: bundle.cacheHit,
      retrievalLatencyMs: bundle.retrievalLatencyMs,
      hitCounts: bundle.hitCounts,
      sourceIds: bundle.sourceIds,
      contextCharacters: bundle.contextCharacters,
      recentMessagesCount: bundle.recentMessages.length,
    });
  }

  @Get('metrics/summary')
  @ApiOperation({ summary: '获取当前用户记忆检索指标汇总' })
  async getMetricsSummary(
    @CurrentUser() user: CurrentUserInfo,
    @Query() query: MemoryMetricsQueryDto,
  ) {
    const summary = await this.memoryMetricsService.getSummary(
      user.userId,
      query.days ?? 7,
    );
    return ApiResponse.ok(summary);
  }

  @Get('metrics/recent')
  @ApiOperation({ summary: '获取当前用户最近的记忆检索 trace' })
  async getRecentMetrics(
    @CurrentUser() user: CurrentUserInfo,
    @Query() query: MemoryTraceQueryDto,
  ) {
    const items = await this.memoryMetricsService.getRecent(
      user.userId,
      {
        limit: query.limit ?? 20,
        days: query.days,
        cacheHit: query.cacheHit,
        routeLabel: query.routeLabel,
        conversationId: query.conversationId,
      },
    );
    return ApiResponse.ok(items);
  }

  @Get('cache/stats')
  @ApiOperation({ summary: '获取记忆上下文缓存状态' })
  async getCacheStats() {
    return ApiResponse.ok(await this.contextCacheService.stats());
  }

  @Delete('cache')
  @ApiOperation({ summary: '清理当前用户的记忆缓存' })
  async clearCache(
    @CurrentUser() user: CurrentUserInfo,
    @Query() query: ClearMemoryCacheDto,
  ) {
    if (query.conversationId) {
      await this.conversationService.findOwnedConversation(
        query.conversationId,
        user.userId,
      );
      const cleared = await this.contextCacheService.invalidateByConversation(
        query.conversationId,
      );
      return ApiResponse.ok({
        scope: 'conversation',
        conversationId: query.conversationId,
        cleared,
      });
    }

    const cleared = await this.contextCacheService.invalidateByUser(user.userId);
    return ApiResponse.ok({
      scope: 'user',
      userId: user.userId,
      cleared,
    });
  }
}
