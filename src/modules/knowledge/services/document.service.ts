import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull } from 'typeorm';
import { Document } from '../entities/document.entity';
import { DocumentChunk } from '../entities/document-chunk.entity';
import { KnowledgeBase } from '../entities/knowledge-base.entity';
import { UploadDocumentDto } from '../dto/upload-document.dto';
import { ChunkingService, ChunkingStrategyType } from './chunking.service';
import { EmbeddingService } from '../../ai/services/embedding.service';

/**
 * 文档服务
 *
 * 负责文档的上传、入库 Pipeline 编排。
 *
 * 入库 Pipeline：
 * 1. 创建文档记录
 * 2. 分块（Chunking）
 * 3. 批量生成 Embedding
 * 4. 写入分块记录（含 embedding + tsvector）
 * 5. 更新文档计数
 *
 * 设计决策：
 * - 使用事务确保数据一致性
 * - 分批 Embedding 避免 API 限流
 * - tsvector 在插入时自动生成（通过数据库触发器或应用层）
 */
@Injectable()
export class DocumentService {
  private readonly logger = new Logger(DocumentService.name);

  constructor(
    @InjectRepository(Document)
    private readonly documentRepository: Repository<Document>,
    @InjectRepository(DocumentChunk)
    private readonly chunkRepository: Repository<DocumentChunk>,
    @InjectRepository(KnowledgeBase)
    private readonly kbRepository: Repository<KnowledgeBase>,
    private readonly chunkingService: ChunkingService,
    private readonly embeddingService: EmbeddingService,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * 上传文档
   *
   * @param kbId - 知识库 ID
   * @param dto - 上传请求
   * @returns 文档信息
   */
  async upload(kbId: string, dto: UploadDocumentDto): Promise<Document> {
    // 1. 检查知识库是否存在
    const kb = await this.kbRepository.findOne({ where: { id: kbId } });
    if (!kb) {
      throw new NotFoundException(`知识库不存在: ${kbId}`);
    }

    this.logger.log(
      `开始处理文档: ${dto.title}, 策略=${dto.chunkingStrategy ?? 'recursive'}`,
    );

    // 2. 使用事务确保数据一致性
    return this.dataSource.transaction(async (manager) => {
      // 2.1 创建文档记录
      const document = manager.create(Document, {
        title: dto.title,
        content: dto.content,
        chunkingStrategy: dto.chunkingStrategy ?? 'recursive',
        knowledgeBaseId: kbId,
        chunkCount: 0,
      });
      await manager.save(document);

      // 2.2 分块
      const chunks = this.chunkingService.chunk(
        dto.content,
        (dto.chunkingStrategy as ChunkingStrategyType) ?? 'recursive',
      );

      this.logger.debug(`分块完成: ${chunks.length} 个分块`);

      // 2.3 批量生成 Embedding
      const embeddings = await this.embeddingService.embed(
        chunks.map((c) => c.content),
      );

      // 2.4 创建分块记录（embedding 序列化为 JSON 字符串存储）
      const chunkEntities = chunks.map((chunk, index) =>
        manager.create(DocumentChunk, {
          content: chunk.content,
          embedding: embeddings[index] ? `[${embeddings[index].join(',')}]` : null,
          chunkIndex: chunk.index,
          documentId: document.id,
        }),
      );

      // 2.5 批量插入分块（含 tsvector 生成）
      // 构建多值 INSERT，一次数据库往返完成所有分块写入
      // 格式：INSERT INTO ... VALUES ($1,$2,$3,$4), ($5,$6,$7,$8), ...
      if (chunkEntities.length > 0) {
        const placeholders: string[] = [];
        const params: (string | number | null)[] = [];
        let paramIndex = 1;

        for (const chunk of chunkEntities) {
          placeholders.push(
            `(gen_random_uuid(), $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, $${paramIndex++}, NOW(), to_tsvector('simple', $${paramIndex++}))`,
          );
          // content 出现两次：一次存储，一次生成 tsvector
          params.push(
            chunk.content,
            chunk.embedding,
            chunk.chunkIndex,
            chunk.documentId,
            chunk.content,
          );
        }

        await manager.query(
          `INSERT INTO document_chunks (id, content, embedding, chunk_index, document_id, created_at, tsvector)
           VALUES ${placeholders.join(', ')}`,
          params,
        );
      }

      // 2.6 更新文档分块计数
      document.chunkCount = chunks.length;
      await manager.save(document);

      // 2.7 更新知识库文档计数
      await manager.increment(KnowledgeBase, { id: kbId }, 'documentCount', 1);

      this.logger.log(`文档处理完成: ${document.id}, 分块数=${chunks.length}`);

      return document;
    });
  }

  /**
   * 获取文档列表
   */
  async findByKnowledgeBase(kbId: string): Promise<Document[]> {
    return this.documentRepository.find({
      where: { knowledgeBaseId: kbId, deletedAt: IsNull() },
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * 软删除文档
   *
   * 使用事务确保文档软删除和知识库计数更新的一致性。
   */
  async softDelete(id: string): Promise<void> {
    const document = await this.documentRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });
    if (!document) {
      throw new NotFoundException(`文档不存在: ${id}`);
    }

    await this.dataSource.transaction(async (manager) => {
      document.deletedAt = new Date();
      await manager.save(document);

      await manager.decrement(
        KnowledgeBase,
        { id: document.knowledgeBaseId },
        'documentCount',
        1,
      );
    });

    this.logger.log(`文档软删除成功: ${id}`);
  }

  /**
   * 获取文档详情（含分块）
   * 过滤已软删除的文档
   */
  async findOne(id: string): Promise<Document> {
    const document = await this.documentRepository.findOne({
      where: { id, deletedAt: IsNull() },
      relations: ['chunks'],
    });

    if (!document) {
      throw new NotFoundException(`文档不存在: ${id}`);
    }

    return document;
  }
}
