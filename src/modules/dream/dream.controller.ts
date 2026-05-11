import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { CurrentUserInfo } from '../../common/decorators/current-user.decorator';
import { ApiResponse } from '../../common/dto/api-response.dto';
import { DreamService, DreamListResult } from './dream.service';
import { Dream } from './entities/dream.entity';
import { CreateDreamDto } from './dto/create-dream.dto';
import { UpdateDreamDto } from './dto/update-dream.dto';
import { DreamQueryDto } from './dto/dream-query.dto';

@ApiTags('梦境')
@Controller('dreams')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class DreamController {
  constructor(private readonly dreamService: DreamService) {}

  @Post()
  @ApiOperation({ summary: '创建梦境记录' })
  async create(
    @CurrentUser() user: CurrentUserInfo,
    @Body() dto: CreateDreamDto,
  ): Promise<ApiResponse<Dream>> {
    const dream = await this.dreamService.create(user.userId, dto);
    return ApiResponse.created(dream, '梦境创建成功');
  }

  @Get()
  @ApiOperation({ summary: '获取梦境列表' })
  async findAll(
    @CurrentUser() user: CurrentUserInfo,
    @Query() query: DreamQueryDto,
  ): Promise<ApiResponse<DreamListResult>> {
    const result = await this.dreamService.findAll(user.userId, query);
    return ApiResponse.ok(result);
  }

  @Get(':id')
  @ApiOperation({ summary: '获取梦境详情' })
  async findOne(
    @CurrentUser() user: CurrentUserInfo,
    @Param('id') id: string,
  ): Promise<ApiResponse<Dream>> {
    const dream = await this.dreamService.findOneOwned(id, user.userId);
    return ApiResponse.ok(dream);
  }

  @Patch(':id')
  @ApiOperation({ summary: '更新梦境' })
  async update(
    @CurrentUser() user: CurrentUserInfo,
    @Param('id') id: string,
    @Body() dto: UpdateDreamDto,
  ): Promise<ApiResponse<Dream>> {
    const dream = await this.dreamService.update(id, user.userId, dto);
    return ApiResponse.ok(dream, '梦境更新成功');
  }

  @Delete(':id')
  @ApiOperation({ summary: '软删除梦境' })
  async remove(
    @CurrentUser() user: CurrentUserInfo,
    @Param('id') id: string,
  ): Promise<ApiResponse<null>> {
    await this.dreamService.remove(id, user.userId);
    return ApiResponse.ok(null, '梦境删除成功');
  }
}
