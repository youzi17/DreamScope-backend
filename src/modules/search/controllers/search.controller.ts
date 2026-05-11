import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { CurrentUser } from '../../../common/decorators/current-user.decorator';
import { ApiResponse } from '../../../common/dto/api-response.dto';
import { SearchService } from '../services/search.service';
import { SearchQueryDto } from '../dto/search.dto';
import type { SearchResult } from '../dto/search.dto';

/**
 * 搜索控制器
 *
 * 职责单一：只处理全文搜索接口。
 * 统计/日历/导出接口在 DashboardController 中。
 */
@Controller('search')
@UseGuards(JwtAuthGuard)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  /**
   * 全文搜索梦境
   *
   * 搜索范围：梦境标题/内容 + assistant 解析消息。
   * 结果以梦境为粒度返回，支持分页。
   */
  @Get()
  async search(
    @CurrentUser('userId') userId: string,
    @Query() query: SearchQueryDto,
  ): Promise<ApiResponse<SearchResult>> {
    const result = await this.searchService.search(userId, query);
    return ApiResponse.ok(result);
  }
}
