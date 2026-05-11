import { DataSource } from 'typeorm';
import { config } from 'dotenv';

// 加载环境变量
config();

/**
 * 数据库初始化脚本
 *
 * 用于执行需要在应用启动前完成的数据库初始化操作：
 * 1. 创建 pgvector 扩展
 * 2. 创建 HNSW 索引（向量检索）
 * 3. 创建 GIN 索引（全文检索）
 *
 * 为什么需要单独的初始化脚本？
 * - pgvector 扩展需要超级用户权限创建
 * - TypeORM synchronize 无法创建扩展
 * - HNSW 索引需要指定参数，TypeORM 无法自动生成
 */
export async function initializeDatabase(): Promise<void> {
  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME || 'postgres',
    password: process.env.DB_PASSWORD || 'postgres',
    database: process.env.DB_DATABASE || 'dreamscope',
    uuidExtension: 'pgcrypto',
  });

  try {
    await dataSource.initialize();
    console.log('数据库连接成功');

    // 1. 创建 UUID 扩展
    await dataSource.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto`);
    console.log('pgcrypto 扩展已创建');

    // 2. 创建 pgvector 扩展
    await dataSource.query(`CREATE EXTENSION IF NOT EXISTS vector`);
    console.log('pgvector 扩展已创建');

    // 3. 创建 pg_trgm 扩展（中文子串搜索）
    // 为什么用 pg_trgm 而非 tsvector？
    // tsvector 的 simple 分词器按空格分词，中文无空格导致整句成为一个 token
    // pg_trgm 基于三字符组匹配，天然支持中文子串搜索
    await dataSource.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
    console.log('pg_trgm 扩展已创建');

    const hasTable = async (tableName: string): Promise<boolean> => {
      const result = await dataSource.query(
        `
        SELECT EXISTS (
          SELECT 1
          FROM information_schema.tables
          WHERE table_schema = 'public'
            AND table_name = $1
        ) AS exists
        `,
        [tableName],
      );
      return result[0]?.exists === true;
    };

    // 4. 创建 HNSW 索引（向量检索）
    // 参数说明：
    // - m=16: 每个节点的连接数，影响召回率和索引大小
    // - ef_construction=64: 构建时的候选集大小，影响构建时间和召回率
    if (await hasTable('document_chunks')) {
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_document_chunks_embedding
        ON document_chunks
        USING hnsw (embedding vector_cosine_ops)
        WITH (m = 16, ef_construction = 64)
      `);
      console.log('HNSW 索引已创建');
    } else {
      console.log('跳过 HNSW 索引创建：document_chunks 表尚不存在');
    }

    // 5. 创建 GIN 索引（知识库全文检索）
    if (await hasTable('document_chunks')) {
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_document_chunks_tsvector
        ON document_chunks
        USING gin (tsvector)
      `);
      console.log('知识库 GIN 索引已创建');
    } else {
      console.log('跳过知识库 GIN 索引创建：document_chunks 表尚不存在');
    }

    // 6. 创建 GIN trigram 索引（梦境搜索）
    if (await hasTable('dreams')) {
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_dreams_title_trgm
        ON dreams USING gin (title gin_trgm_ops)
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_dreams_content_trgm
        ON dreams USING gin (content gin_trgm_ops)
      `);
      console.log('dreams GIN trigram 索引已创建');
    } else {
      console.log('跳过 dreams GIN trigram 索引创建：dreams 表尚不存在');
    }

    if (await hasTable('messages')) {
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_messages_content_trgm
        ON messages USING gin (content gin_trgm_ops)
      `);
      console.log('messages GIN trigram 索引已创建');
    } else {
      console.log('跳过 messages GIN trigram 索引创建：messages 表尚不存在');
    }

    if (await hasTable('user_memory_items')) {
      await dataSource.query(`
        UPDATE user_memory_items
        SET tsvector = to_tsvector(
          'simple',
          COALESCE(title, '') || ' ' || content || ' ' || COALESCE(CAST("jsonPayload" AS text), '')
        )
        WHERE tsvector IS NULL
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_memory_items_content_trgm
        ON user_memory_items USING gin (content gin_trgm_ops)
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_memory_items_title_trgm
        ON user_memory_items USING gin (title gin_trgm_ops)
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_memory_items_embedding
        ON user_memory_items
        USING hnsw (embedding vector_cosine_ops)
        WITH (m = 16, ef_construction = 64)
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_memory_items_tsvector
        ON user_memory_items USING gin (tsvector)
      `);
      console.log('user_memory_items 索引已创建');
    } else {
      console.log('跳过 user_memory_items 索引创建：表尚不存在');
    }

    if (await hasTable('user_media_memories')) {
      await dataSource.query(`
        UPDATE user_media_memories
        SET tsvector = to_tsvector(
          'simple',
          COALESCE(caption, '') || ' ' || COALESCE("relationText", '') || ' ' || COALESCE("ocrText", '')
        )
        WHERE tsvector IS NULL
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_media_memories_caption_trgm
        ON user_media_memories USING gin (caption gin_trgm_ops)
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_media_memories_relation_trgm
        ON user_media_memories USING gin ("relationText" gin_trgm_ops)
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_media_memories_ocr_trgm
        ON user_media_memories USING gin ("ocrText" gin_trgm_ops)
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_media_memories_embedding
        ON user_media_memories
        USING hnsw (embedding vector_cosine_ops)
        WITH (m = 16, ef_construction = 64)
      `);
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_user_media_memories_tsvector
        ON user_media_memories USING gin (tsvector)
      `);
      console.log('user_media_memories 索引已创建');
    } else {
      console.log('跳过 user_media_memories 索引创建：表尚不存在');
    }

    if (await hasTable('conversation_summaries')) {
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_conversation_summaries_summary_trgm
        ON conversation_summaries USING gin ("summaryText" gin_trgm_ops)
      `);
      console.log('conversation_summaries 索引已创建');
    } else {
      console.log('跳过 conversation_summaries 索引创建：表尚不存在');
    }

    if (await hasTable('context_retrieval_traces')) {
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_context_retrieval_traces_query_trgm
        ON context_retrieval_traces USING gin (query gin_trgm_ops)
      `);
      console.log('context_retrieval_traces 索引已创建');
    } else {
      console.log('跳过 context_retrieval_traces 索引创建：表尚不存在');
    }

    if (await hasTable('memory_evaluation_datasets')) {
      await dataSource.query(`
        CREATE INDEX IF NOT EXISTS idx_memory_evaluation_datasets_name_trgm
        ON memory_evaluation_datasets USING gin (name gin_trgm_ops)
      `);
      console.log('memory_evaluation_datasets 索引已创建');
    } else {
      console.log('跳过 memory_evaluation_datasets 索引创建：表尚不存在');
    }

    console.log('数据库初始化完成');
  } catch (error) {
    console.error('数据库初始化失败:', error);
    throw error;
  } finally {
    await dataSource.destroy();
  }
}

// 直接运行时执行初始化
if (require.main === module) {
  initializeDatabase()
    .then(() => process.exit(0))
    .catch(() => process.exit(1));
}
