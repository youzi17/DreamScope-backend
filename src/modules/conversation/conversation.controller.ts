import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserInfo } from '../../common/decorators/current-user.decorator';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { ConversationService } from './conversation.service';
import { Conversation } from './entities/conversation.entity';
import { MessageListResponse } from './dto/message-response.dto';

@ApiTags('对话')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class ConversationController {
  constructor(private readonly conversationService: ConversationService) {}

  @Get('dreams/:dreamId/conversations')
  @ApiOperation({ summary: '获取梦境的对话列表' })
  async getDreamConversations(
    @CurrentUser() user: CurrentUserInfo,
    @Param('dreamId') dreamId: string,
  ): Promise<ApiResponse<Conversation[]>> {
    const conversations = await this.conversationService.findByDream(
      dreamId,
      user.userId,
    );
    return ApiResponse.ok(conversations);
  }

  @Get('conversations/:id/messages')
  @ApiOperation({ summary: '获取对话消息历史' })
  async getMessages(
    @CurrentUser() user: CurrentUserInfo,
    @Param('id') id: string,
  ): Promise<ApiResponse<MessageListResponse>> {
    const items = await this.conversationService.getMessages(id, user.userId);
    return ApiResponse.ok({
      conversationId: id,
      items,
    } satisfies MessageListResponse);
  }
}
