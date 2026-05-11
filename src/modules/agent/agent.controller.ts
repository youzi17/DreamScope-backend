import {
  Body,
  Controller,
  NotFoundException,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserInfo } from '../../common/decorators/current-user.decorator';
import { DreamService } from '../dream/dream.service';
import { ConversationService } from '../conversation/conversation.service';
import { SendMessageDto } from '../conversation/dto/send-message.dto';
import { UserService } from '../user/user.service';
import { AgentService } from './agent.service';
import { AgentEventDto } from './dto/agent-event.dto';

@ApiTags('Agent')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class AgentController {
  constructor(
    private readonly agentService: AgentService,
    private readonly dreamService: DreamService,
    private readonly conversationService: ConversationService,
    private readonly userService: UserService,
  ) {}

  @Post('dreams/:dreamId/interpret')
  @ApiOperation({ summary: '发起梦境解析（SSE）' })
  async interpret(
    @CurrentUser() currentUser: CurrentUserInfo,
    @Param('dreamId') dreamId: string,
    @Res() response: Response,
  ): Promise<void> {
    const dream = await this.dreamService.findOneOwned(
      dreamId,
      currentUser.userId,
    );
    const user = await this.userService.findById(currentUser.userId);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    const conversation = await this.conversationService.createForDream(
      dream,
      currentUser.userId,
    );

    await this.writeEventStream(
      response,
      this.agentService.interpretDream(dream, conversation, user),
    );
  }

  @Post('conversations/:id/messages')
  @ApiOperation({ summary: '追问对话（SSE）' })
  async chat(
    @CurrentUser() currentUser: CurrentUserInfo,
    @Param('id') conversationId: string,
    @Body() dto: SendMessageDto,
    @Res() response: Response,
  ): Promise<void> {
    const conversation = await this.conversationService.findOwnedConversation(
      conversationId,
      currentUser.userId,
    );
    const history = await this.conversationService.getMessages(
      conversationId,
      currentUser.userId,
    );
    const user = await this.userService.findById(currentUser.userId);
    if (!user) {
      throw new NotFoundException('用户不存在');
    }

    await this.writeEventStream(
      response,
      this.agentService.continueConversation(
        conversation.dream,
        conversation,
        user,
        history,
        dto.content,
      ),
    );
  }

  private async writeEventStream(
    response: Response,
    stream: AsyncIterable<AgentEventDto>,
  ): Promise<void> {
    response.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    response.setHeader('Cache-Control', 'no-cache, no-transform');
    response.setHeader('Connection', 'keep-alive');
    response.flushHeaders();

    try {
      for await (const event of stream) {
        response.write(`data: ${JSON.stringify(event)}\n\n`);
      }
    } catch (error) {
      const errorEvent: AgentEventDto = {
        type: 'error',
        message: error instanceof Error ? error.message : '流式响应失败',
      };
      response.write(`data: ${JSON.stringify(errorEvent)}\n\n`);
    } finally {
      response.end();
    }
  }
}
