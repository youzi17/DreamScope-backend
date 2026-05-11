import { Injectable } from '@nestjs/common';
import { RetrievalService } from '../../knowledge/services/retrieval.service';
import { SchoolType } from '../../ai/dto/structured-output.dto';
import {
  AgentTool,
  AgentToolExecutionResult,
} from '../interfaces/tool.interface';
import { ToolDefinition } from '../../ai/providers/ai-provider.interface';
import { readRequiredString, readOptionalInteger } from './tool-utils';

const SUPPORTED_SCHOOLS: SchoolType[] = ['freudian', 'lacanian', 'zhougong'];

@Injectable()
export class KnowledgeSearchTool implements AgentTool {
  readonly name = 'knowledge_search';
  readonly description =
    '从心理学知识库检索相关理论片段，适合在需要找依据、找学派材料时调用。';
  readonly parameters: Record<string, unknown> = {
    type: 'object',
    properties: {
      query: {
        type: 'string',
        description: '检索查询词，应包含梦境象征和问题重点',
      },
      school: {
        type: 'string',
        enum: SUPPORTED_SCHOOLS,
        description: '学派筛选，不传表示跨学派检索',
      },
      topK: {
        type: 'integer',
        minimum: 1,
        maximum: 10,
        default: 5,
        description: '返回结果数量',
      },
    },
    required: ['query'],
    additionalProperties: false,
  };

  constructor(private readonly retrievalService: RetrievalService) {}

  async execute(
    args: Record<string, unknown>,
  ): Promise<AgentToolExecutionResult> {
    const query = readRequiredString(this.name, args, 'query');
    const school = this.readOptionalSchool(args, 'school');
    const topK = readOptionalInteger(this.name, args, 'topK', 5);

    const results = await this.retrievalService.search(query, {
      topK,
      school,
    });

    const sources = results.map((result) => ({
      chunkId: result.chunkId,
      score: result.score,
      source: result.source ?? null,
      documentId: result.documentId,
    }));

    const content =
      results.length > 0
        ? results
            .map(
              (result, index) =>
                `[${index + 1}] score=${result.score.toFixed(4)}, source=${result.source ?? 'unknown'}, chunkId=${result.chunkId}\n${result.content}`,
            )
            .join('\n\n')
        : '未检索到相关知识片段。';

    return {
      content,
      summary: `找到 ${results.length} 条相关知识片段`,
      sources,
    };
  }

  toDefinition(): ToolDefinition {
    return {
      type: 'function',
      function: {
        name: this.name,
        description: this.description,
        parameters: this.parameters,
      },
    };
  }

  private readOptionalSchool(
    args: Record<string, unknown>,
    key: string,
  ): SchoolType | undefined {
    const value = args[key];
    if (value === undefined) {
      return undefined;
    }
    if (typeof value !== 'string' || !SUPPORTED_SCHOOLS.includes(value as SchoolType)) {
      throw new Error(`${this.name}.${key} 必须是受支持的学派`);
    }
    return value as SchoolType;
  }
}
