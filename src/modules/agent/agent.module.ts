import { Module } from '@nestjs/common';
import { AgentController } from './agent.controller';
import { AgentService } from './agent.service';
import { ToolRegistry } from './tools/tool-registry';
import { KnowledgeSearchTool } from './tools/knowledge-search.tool';
import { SymbolExtractTool } from './tools/symbol-extract.tool';
import { SchoolInterpretTool } from './tools/school-interpret.tool';
import { DreamSummaryTool } from './tools/dream-summary.tool';
import { ContextManagerService } from './services/context-manager.service';
import { PromptBuilderService } from './services/prompt-builder.service';
import { IntentClassifierService } from './services/intent-classifier.service';
import { StatisticsPipelineService } from './services/statistics-pipeline.service';
import { ComparisonPipelineService } from './services/comparison-pipeline.service';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { ConversationModule } from '../conversation/conversation.module';
import { DreamModule } from '../dream/dream.module';
import { UserModule } from '../user/user.module';
import { MemoryModule } from '../memory/memory.module';
import { SearchModule } from '../search/search.module';

@Module({
  imports: [
    KnowledgeModule,
    ConversationModule,
    DreamModule,
    UserModule,
    MemoryModule,
    /** SearchModule 导出 StatisticsService 和 SearchService，供统计/对比 Pipeline 复用 */
    SearchModule,
  ],
  controllers: [AgentController],
  providers: [
    AgentService,
    ToolRegistry,
    KnowledgeSearchTool,
    SymbolExtractTool,
    SchoolInterpretTool,
    DreamSummaryTool,
    ContextManagerService,
    PromptBuilderService,
    // 意图路由相关
    IntentClassifierService,
    StatisticsPipelineService,
    ComparisonPipelineService,
  ],
  exports: [AgentService],
})
export class AgentModule {}

