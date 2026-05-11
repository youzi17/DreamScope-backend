import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { MemoryEvaluationService } from '../modules/memory/services/memory-evaluation.service';

async function run(): Promise<void> {
  const [, , userId, datasetId, limitArg] = process.argv;
  if (!userId || !datasetId) {
    throw new Error(
      '用法: npm run memory:evaluate -- <userId> <datasetId> [limitItems]',
    );
  }

  const limitItems = limitArg ? Number(limitArg) : undefined;
  if (limitItems !== undefined && !Number.isInteger(limitItems)) {
    throw new Error('limitItems 必须是整数');
  }

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: false,
  });

  try {
    const memoryEvaluationService = app.get(MemoryEvaluationService);
    const runResult = await memoryEvaluationService.runDataset(userId, {
      datasetId,
      useCache: false,
      limitItems,
      name: `CLI Eval ${new Date().toISOString()}`,
    });

    console.log(
      JSON.stringify(
        {
          runId: runResult.id,
          datasetId: runResult.datasetId,
          itemCount: runResult.itemCount,
          avgContextPrecision: Number(runResult.avgContextPrecision),
          avgContextRecall: Number(runResult.avgContextRecall),
          avgFaithfulness: Number(runResult.avgFaithfulness),
          avgAnswerRelevancy: Number(runResult.avgAnswerRelevancy),
        },
        null,
        2,
      ),
    );
  } finally {
    await app.close();
  }
}

run().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`记忆评测执行失败: ${message}`);
  process.exit(1);
});
