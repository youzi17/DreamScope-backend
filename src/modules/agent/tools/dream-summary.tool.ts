import { Injectable } from '@nestjs/common';
import { AiService } from '../../ai/ai.service';
import {
  AgentTool,
  AgentToolExecutionResult,
} from '../interfaces/tool.interface';
import { ToolDefinition } from '../../ai/providers/ai-provider.interface';
import { readRequiredString } from './tool-utils';

@Injectable()
export class DreamSummaryTool implements AgentTool {
  readonly name = 'dream_summary';
  readonly description =
    '综合多个学派的已有解析结果，输出一段最终总结。';
  readonly parameters: Record<string, unknown> = {
    type: 'object',
    properties: {
      interpretations: {
        type: 'string',
        description: '多个学派解析结果的文本或 JSON 串',
      },
    },
    required: ['interpretations'],
    additionalProperties: false,
  };

  constructor(private readonly aiService: AiService) {}

  async execute(
    args: Record<string, unknown>,
  ): Promise<AgentToolExecutionResult> {
    const interpretations = readRequiredString(this.name, args, 'interpretations');
    const response = await this.aiService.chat(
      [
        {
          role: 'system',
          content:
            '你是梦境解析整合专家。请把多个学派的解析整合成一段清晰、克制、带边界感的中文总结。',
        },
        {
          role: 'user',
          content: interpretations,
        },
      ],
      {
        temperature: 0.3,
        maxTokens: 1000,
      },
    );

    return {
      content: response.content,
      summary: '综合总结生成完成',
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
}
