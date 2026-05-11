import { Controller, Get, Post, Body, Param, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { KnowledgeBaseService } from '../services/knowledge-base.service';
import { CreateKnowledgeBaseDto } from '../dto/create-knowledge-base.dto';
import { KnowledgeBase } from '../entities/knowledge-base.entity';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ApiResponse } from '../../../common/dto/api-response.dto';

/**
 * 知识库控制器
 *
 * 负责知识库的 CRUD 接口。
 */
@ApiTags('知识库')
@Controller('knowledge-bases')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class KnowledgeBaseController {
  constructor(private readonly kbService: KnowledgeBaseService) {}

  @Post()
  @ApiOperation({ summary: '创建知识库' })
  async create(
    @Body() dto: CreateKnowledgeBaseDto,
  ): Promise<ApiResponse<KnowledgeBase>> {
    const kb = await this.kbService.create(dto);
    return ApiResponse.created(kb, '知识库创建成功');
  }

  @Get()
  @ApiOperation({ summary: '获取知识库列表' })
  async findAll(): Promise<ApiResponse<KnowledgeBase[]>> {
    const list = await this.kbService.findAll();
    return ApiResponse.ok(list);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取知识库详情' })
  async findOne(@Param('id') id: string): Promise<ApiResponse<KnowledgeBase>> {
    const kb = await this.kbService.findOne(id);
    return ApiResponse.ok(kb);
  }
}
