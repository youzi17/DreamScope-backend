import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { KnowledgeBase } from '../entities/knowledge-base.entity';
import { CreateKnowledgeBaseDto } from '../dto/create-knowledge-base.dto';

/**
 * 知识库服务
 *
 * 负责知识库的 CRUD 操作。
 *
 * 设计决策：
 * - documentCount 字段缓存文档数量，由 DocumentService 通过 increment/decrement 维护
 */
@Injectable()
export class KnowledgeBaseService {
  private readonly logger = new Logger(KnowledgeBaseService.name);

  constructor(
    @InjectRepository(KnowledgeBase)
    private readonly kbRepository: Repository<KnowledgeBase>,
  ) {}

  /**
   * 创建知识库
   */
  async create(dto: CreateKnowledgeBaseDto): Promise<KnowledgeBase> {
    const kb = this.kbRepository.create({
      name: dto.name,
      description: dto.description ?? null,
      school: dto.school ?? null,
      documentCount: 0,
    });

    const saved = await this.kbRepository.save(kb);
    this.logger.log(`知识库创建成功: ${saved.id} - ${saved.name}`);

    return saved;
  }

  /**
   * 获取知识库列表
   */
  async findAll(): Promise<KnowledgeBase[]> {
    return this.kbRepository.find({
      order: { createdAt: 'DESC' },
    });
  }

  /**
   * 获取知识库详情
   */
  async findOne(id: string): Promise<KnowledgeBase> {
    const kb = await this.kbRepository.findOne({
      where: { id },
      relations: ['documents'],
    });

    if (!kb) {
      throw new NotFoundException(`知识库不存在: ${id}`);
    }

    return kb;
  }

  /**
   * 删除知识库
   *
   * 注意：删除知识库会级联删除所有文档和分块。
   * 这里使用物理删除，因为知识库删除是管理员操作。
   */
  async remove(id: string): Promise<void> {
    const kb = await this.findOne(id);
    await this.kbRepository.remove(kb);
    this.logger.log(`知识库删除成功: ${id}`);
  }
}
