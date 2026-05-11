import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserInfo } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { ConversationService } from '../conversation/conversation.service';
import { ConversationSummaryService } from './services/conversation-summary.service';
import { UpsertConversationSummaryDto } from './dto/upsert-conversation-summary.dto';
import { ConversationSummaryResponseDto } from './dto/conversation-summary-response.dto';

@ApiTags('记忆')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('conversations')
export class MemoryConversationController {
  constructor(
    private readonly conversationService: ConversationService,
    private readonly conversationSummaryService: ConversationSummaryService,
  ) {}

  @Get(':id/summary')
  @ApiOperation({ summary: '获取指定会话的摘要' })
  async getConversationSummary(
    @CurrentUser() user: CurrentUserInfo,
    @Param('id') conversationId: string,
  ): Promise<ApiResponse<ConversationSummaryResponseDto | null>> {
    await this.conversationService.findOwnedConversation(
      conversationId,
      user.userId,
    );

    const summary = await this.conversationSummaryService.getByConversationId(
      conversationId,
    );

    return ApiResponse.ok(summary ? this.toResponse(summary) : null);
  }

  @Post(':id/summary')
  @ApiOperation({ summary: '写入或更新指定会话的摘要' })
  async upsertConversationSummary(
    @CurrentUser() user: CurrentUserInfo,
    @Param('id') conversationId: string,
    @Body() dto: UpsertConversationSummaryDto,
  ): Promise<ApiResponse<ConversationSummaryResponseDto>> {
    const conversation = await this.conversationService.findOwnedConversation(
      conversationId,
      user.userId,
    );
    const coveredMessageCount =
      dto.coveredMessageCount ??
      (await this.conversationService.getMessages(conversationId, user.userId))
        .length;

    const summary = await this.conversationSummaryService.upsertSummary({
      conversationId,
      userId: user.userId,
      dreamId: conversation.dreamId,
      summaryText: dto.summaryText,
      summaryJson: dto.summaryJson,
      coveredMessageCount,
      updatedBy: dto.updatedBy ?? 'manual',
    });

    return ApiResponse.ok(this.toResponse(summary));
  }

  private toResponse(
    summary: Awaited<
      ReturnType<ConversationSummaryService['getByConversationId']>
    > extends infer T
      ? Exclude<T, null>
      : never,
  ): ConversationSummaryResponseDto {
    return {
      id: summary.id,
      conversationId: summary.conversationId,
      dreamId: summary.dreamId,
      userId: summary.userId,
      summaryText: summary.summaryText,
      summaryJson: summary.summaryJson,
      coveredMessageCount: summary.coveredMessageCount,
      version: summary.version,
      updatedBy: summary.updatedBy,
      createdAt: summary.createdAt,
      updatedAt: summary.updatedAt,
    };
  }
}
