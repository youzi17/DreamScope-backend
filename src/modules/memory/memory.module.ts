import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UserProfile } from './entities/user-profile.entity';
import { UserMemoryItem } from './entities/user-memory-item.entity';
import { ConversationSummary } from './entities/conversation-summary.entity';
import { UserMediaMemory } from './entities/user-media-memory.entity';
import { ContextRetrievalTrace } from './entities/context-retrieval-trace.entity';
import { MemoryEvaluationDataset } from './entities/memory-evaluation-dataset.entity';
import { MemoryEvaluationRun } from './entities/memory-evaluation-run.entity';
import { MemoryController } from './memory.controller';
import { MemoryConversationController } from './memory-conversation.controller';
import { MemoryEvaluationController } from './memory-evaluation.controller';
import { ProfileMemoryService } from './services/profile-memory.service';
import { CollectionMemoryService } from './services/collection-memory.service';
import { ConversationSummaryService } from './services/conversation-summary.service';
import { MediaMemoryService } from './services/media-memory.service';
import { ContextRetrievalService } from './services/context-retrieval.service';
import { QueryRouterService } from './services/query-router.service';
import { ContextCacheService } from './services/context-cache.service';
import { MemoryMetricsService } from './services/memory-metrics.service';
import { MemoryEvaluationService } from './services/memory-evaluation.service';
import { UserModule } from '../user/user.module';
import { ConversationModule } from '../conversation/conversation.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      UserProfile,
      UserMemoryItem,
      ConversationSummary,
      UserMediaMemory,
      ContextRetrievalTrace,
      MemoryEvaluationDataset,
      MemoryEvaluationRun,
    ]),
    UserModule,
    ConversationModule,
  ],
  controllers: [
    MemoryController,
    MemoryConversationController,
    MemoryEvaluationController,
  ],
  providers: [
    ProfileMemoryService,
    CollectionMemoryService,
    ConversationSummaryService,
    MediaMemoryService,
    ContextRetrievalService,
    QueryRouterService,
    ContextCacheService,
    MemoryMetricsService,
    MemoryEvaluationService,
  ],
  exports: [
    ProfileMemoryService,
    CollectionMemoryService,
    ConversationSummaryService,
    MediaMemoryService,
    ContextRetrievalService,
    QueryRouterService,
    ContextCacheService,
    MemoryMetricsService,
    MemoryEvaluationService,
  ],
})
export class MemoryModule {}
