import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Dream } from '../dream/entities/dream.entity';
import { Conversation } from '../conversation/entities/conversation.entity';
import { Message } from '../conversation/entities/message.entity';
import { SearchController } from './controllers/search.controller';
import { DashboardController } from './controllers/dashboard.controller';
import { SearchService } from './services/search.service';
import { StatisticsService } from './services/statistics.service';
import { CalendarService } from './services/calendar.service';
import { ExportService } from './services/export.service';

/**
 * 搜索与数据分析模块
 *
 * 纯数据查询模块，不依赖 AiModule 和 KnowledgeModule。
 * 复用 Dream、Conversation、Message 三个 Entity 进行聚合查询。
 *
 * Controller 拆分为两个，遵循单一职责：
 * - SearchController：全文搜索
 * - DashboardController：统计 + 日历 + 导出
 *
 * exports 导出 StatisticsService 和 SearchService，
 * 供 AgentModule 的统计查询 Pipeline 和对比 Pipeline 复用。
 */
@Module({
  imports: [TypeOrmModule.forFeature([Dream, Conversation, Message])],
  controllers: [SearchController, DashboardController],
  providers: [SearchService, StatisticsService, CalendarService, ExportService],
  exports: [StatisticsService, SearchService],
})
export class SearchModule {}
