import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserInfo } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CreateMemoryEvaluationDatasetDto } from './dto/create-memory-evaluation-dataset.dto';
import { ListMemoryEvaluationRunsDto } from './dto/list-memory-evaluation-runs.dto';
import { RunMemoryEvaluationDto } from './dto/run-memory-evaluation.dto';
import { MemoryEvaluationService } from './services/memory-evaluation.service';

@ApiTags('记忆评测')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('users/me/memory/evaluations')
export class MemoryEvaluationController {
  constructor(
    private readonly memoryEvaluationService: MemoryEvaluationService,
  ) {}

  @Post('datasets')
  @ApiOperation({ summary: '创建记忆/RAG 评测数据集' })
  async createDataset(
    @CurrentUser() user: CurrentUserInfo,
    @Body() dto: CreateMemoryEvaluationDatasetDto,
  ) {
    const dataset = await this.memoryEvaluationService.createDataset(
      user.userId,
      dto,
    );
    return ApiResponse.created(dataset);
  }

  @Get('datasets')
  @ApiOperation({ summary: '获取当前用户的评测数据集列表' })
  async listDatasets(@CurrentUser() user: CurrentUserInfo) {
    const datasets = await this.memoryEvaluationService.listDatasets(user.userId);
    return ApiResponse.ok(datasets);
  }

  @Get('datasets/:id')
  @ApiOperation({ summary: '获取单个评测数据集详情' })
  async getDataset(
    @CurrentUser() user: CurrentUserInfo,
    @Param('id') id: string,
  ) {
    const dataset = await this.memoryEvaluationService.getDataset(user.userId, id);
    return ApiResponse.ok(dataset);
  }

  @Post('runs')
  @ApiOperation({ summary: '执行一次离线记忆/RAG 评测' })
  async runDataset(
    @CurrentUser() user: CurrentUserInfo,
    @Body() dto: RunMemoryEvaluationDto,
  ) {
    const run = await this.memoryEvaluationService.runDataset(user.userId, dto);
    return ApiResponse.created(run);
  }

  @Get('runs')
  @ApiOperation({ summary: '获取当前用户的评测运行列表' })
  async listRuns(
    @CurrentUser() user: CurrentUserInfo,
    @Query() query: ListMemoryEvaluationRunsDto,
  ) {
    const runs = await this.memoryEvaluationService.listRuns(
      user.userId,
      query.limit ?? 20,
    );
    return ApiResponse.ok(runs);
  }

  @Get('runs/:id')
  @ApiOperation({ summary: '获取单次评测运行详情' })
  async getRun(
    @CurrentUser() user: CurrentUserInfo,
    @Param('id') id: string,
  ) {
    const run = await this.memoryEvaluationService.getRun(user.userId, id);
    return ApiResponse.ok(run);
  }
}
