import {
  Controller,
  Get,
  Post,
  Query,
  Param,
  Res,
  Body,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ApiResponse } from '../../../common/dto/api-response.dto';
import { StatisticsService } from '../services/statistics.service';
import { CalendarService } from '../services/calendar.service';
import { ExportService } from '../services/export.service';
import { EmotionTrendQueryDto, SymbolRankQueryDto } from '../dto/statistics.dto';
import { CalendarQueryDto } from '../dto/calendar.dto';
import { ExportRequestDto } from '../dto/export.dto';
import type { EmotionTrendItem, SymbolRankItem, OverviewStatistics } from '../dto/statistics.dto';
import type { CalendarData } from '../dto/calendar.dto';
import type { ExportResult } from '../dto/export.dto';

/**
 * 仪表盘控制器
 *
 * 统计、日历、导出三类接口。
 * 与 SearchController 分离，遵循单一职责原则。
 */
@Controller()
@UseGuards(JwtAuthGuard)
export class DashboardController {
  constructor(
    private readonly statisticsService: StatisticsService,
    private readonly calendarService: CalendarService,
    private readonly exportService: ExportService,
  ) {}

  // ==================== 统计接口 ====================

  /** 情绪趋势统计 */
  @Get('statistics/emotions')
  async getEmotionTrend(
    @CurrentUser('userId') userId: string,
    @Query() query: EmotionTrendQueryDto,
  ): Promise<ApiResponse<EmotionTrendItem[]>> {
    const data = await this.statisticsService.getEmotionTrend(userId, query);
    return ApiResponse.ok(data);
  }

  /** 高频象征排行 */
  @Get('statistics/symbols')
  async getSymbolRank(
    @CurrentUser('userId') userId: string,
    @Query() query: SymbolRankQueryDto,
  ): Promise<ApiResponse<SymbolRankItem[]>> {
    const data = await this.statisticsService.getSymbolRank(userId, query);
    return ApiResponse.ok(data);
  }

  /** 解析次数概览 */
  @Get('statistics/overview')
  async getOverview(
    @CurrentUser('userId') userId: string,
  ): Promise<ApiResponse<OverviewStatistics>> {
    const data = await this.statisticsService.getOverview(userId);
    return ApiResponse.ok(data);
  }

  // ==================== 日历接口 ====================

  /** 日历数据（按月） */
  @Get('calendar')
  async getCalendar(
    @CurrentUser('userId') userId: string,
    @Query() query: CalendarQueryDto,
  ): Promise<ApiResponse<CalendarData>> {
    const data = await this.calendarService.getMonthData(userId, query);
    return ApiResponse.ok(data);
  }

  // ==================== 导出接口 ====================

  /** 请求导出 JSON */
  @Post('export/json')
  async requestExport(
    @CurrentUser('userId') userId: string,
    @Body() _dto: ExportRequestDto,
  ): Promise<ApiResponse<ExportResult>> {
    const result = await this.exportService.exportJson(userId);
    return ApiResponse.ok(result);
  }

  /**
   * 下载导出文件
   *
   * 带所有权校验：只能下载自己的导出文件。
   * 使用 @Res() 直接发送文件流，不走统一响应格式。
   */
  @Get('export/download/:fileId')
  async downloadExport(
    @CurrentUser('userId') userId: string,
    @Param('fileId') fileId: string,
    @Res() res: Response,
  ): Promise<void> {
    const filePath = this.exportService.getFilePath(fileId, userId);

    res.setHeader('Content-Type', 'application/json');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="dreamscope-export-${fileId.substring(0, 8)}.json"`,
    );
    res.sendFile(filePath);
  }
}
