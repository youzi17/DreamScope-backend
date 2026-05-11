import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { DocumentService } from '../services/document.service';
import { UploadDocumentDto } from '../dto/upload-document.dto';
import { Document } from '../entities/document.entity';
import { JwtAuthGuard } from '../../../common/guards/jwt-auth.guard';
import { ApiResponse } from '../../../common/dto/api-response.dto';

/**
 * 文档控制器
 *
 * 负责文档的上传、列表、删除等接口。
 */
@ApiTags('文档')
@Controller()
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class DocumentController {
  constructor(private readonly documentService: DocumentService) {}

  @Post('knowledge-bases/:id/documents')
  @ApiOperation({ summary: '上传文档到知识库' })
  async upload(
    @Param('id') kbId: string,
    @Body() dto: UploadDocumentDto,
  ): Promise<ApiResponse<Document>> {
    const document = await this.documentService.upload(kbId, dto);
    return ApiResponse.created(document, '文档上传成功');
  }

  @Get('knowledge-bases/:id/documents')
  @ApiOperation({ summary: '获取知识库的文档列表' })
  async findByKnowledgeBase(
    @Param('id') kbId: string,
  ): Promise<ApiResponse<Document[]>> {
    const documents = await this.documentService.findByKnowledgeBase(kbId);
    return ApiResponse.ok(documents);
  }

  @Delete('documents/:id')
  @ApiOperation({ summary: '软删除文档' })
  async softDelete(@Param('id') id: string): Promise<ApiResponse<null>> {
    await this.documentService.softDelete(id);
    return ApiResponse.ok(null, '文档删除成功');
  }

  @Get('documents/:id')
  @ApiOperation({ summary: '获取文档详情（含分块）' })
  async findOne(@Param('id') id: string): Promise<ApiResponse<Document>> {
    const document = await this.documentService.findOne(id);
    return ApiResponse.ok(document);
  }
}
