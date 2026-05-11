import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { RetrievalService } from '../services/retrieval.service';
import { RetrievalDto } from '../dto/retrieval.dto';
import { RetrievalResult } from '../strategies/retrieval/retrieval.interface';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ApiResponse } from '../../../common/dto/api-response.dto';

/**
 * 检索控制器
 *
 * 提供检索调试接口。
 */
@ApiTags('检索')
@Controller('knowledge')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class RetrievalController {
  constructor(private readonly retrievalService: RetrievalService) {}

  @Post('retrieve')
  @ApiOperation({ summary: '执行混合检索（BM25 + 向量 + RRF）' })
  async retrieve(
    @Body() dto: RetrievalDto,
  ): Promise<ApiResponse<RetrievalResult[]>> {
    const results = await this.retrievalService.search(dto.query, {
      topK: dto.topK ?? 10,
      school: dto.school,
    });
    return ApiResponse.ok(results);
  }

  @Post('retrieve/vector')
  @ApiOperation({ summary: '仅向量检索（调试用）' })
  async vectorRetrieve(
    @Body() dto: RetrievalDto,
  ): Promise<ApiResponse<RetrievalResult[]>> {
    const results = await this.retrievalService.vectorSearch(dto.query, {
      topK: dto.topK ?? 10,
      school: dto.school,
    });
    return ApiResponse.ok(results);
  }

  @Post('retrieve/bm25')
  @ApiOperation({ summary: '仅 BM25 检索（调试用）' })
  async bm25Retrieve(
    @Body() dto: RetrievalDto,
  ): Promise<ApiResponse<RetrievalResult[]>> {
    const results = await this.retrievalService.bm25Search(dto.query, {
      topK: dto.topK ?? 10,
      school: dto.school,
    });
    return ApiResponse.ok(results);
  }
}
