import { Injectable } from '@nestjs/common';
import { AiService } from '../../ai/ai.service';
import {
  SCHOOL_PROMPTS,
  SchoolInterpretationResult,
  SchoolType,
} from '../../ai/dto/structured-output.dto';
import {
  AgentTool,
  AgentToolExecutionResult,
} from '../interfaces/tool.interface';
import { ToolDefinition } from '../../ai/providers/ai-provider.interface';
import { readRequiredString } from './tool-utils';

const SUPPORTED_SCHOOLS: SchoolType[] = ['freudian', 'lacanian', 'zhougong'];

@Injectable()
export class SchoolInterpretTool implements AgentTool {
  readonly name = 'school_interpret';
  readonly description =
    '基于特定学派和检索结果生成结构化解析，适合在拿到知识上下文后形成专业视角。';
  readonly parameters: Record<string, unknown> = {
    type: 'object',
    properties: {
      school: {
        type: 'string',
        enum: SUPPORTED_SCHOOLS,
        description: '指定要采用的梦境解析学派',
      },
      dreamContent: {
        type: 'string',
        description: '梦境原文',
      },
      knowledgeContext: {
        type: 'string',
        description: '从知识库检索到的参考材料',
      },
    },
    required: ['school', 'dreamContent', 'knowledgeContext'],
    additionalProperties: false,
  };

  constructor(private readonly aiService: AiService) {}

  async execute(
    args: Record<string, unknown>,
  ): Promise<AgentToolExecutionResult> {
    const school = this.readRequiredSchool(args, 'school');
    const dreamContent = readRequiredString(this.name, args, 'dreamContent');
    const knowledgeContext = readRequiredString(this.name, args, 'knowledgeContext');

    const result =
      await this.aiService.chatStructured<SchoolInterpretationResult>(
        [
          {
            role: 'system',
            content: SCHOOL_PROMPTS[school],
          },
          {
            role: 'user',
            content: `梦境内容：\n${dreamContent}\n\n知识上下文：\n${knowledgeContext}`,
          },
        ],
        `${school} interpretation`,
      );

    return {
      content: JSON.stringify(result.data, null, 2),
      summary: `${school} 学派解析完成`,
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

  private readRequiredSchool(
    args: Record<string, unknown>,
    key: string,
  ): SchoolType {
    const value = args[key];
    if (
      typeof value !== 'string' ||
      !SUPPORTED_SCHOOLS.includes(value as SchoolType)
    ) {
      throw new Error(`${this.name}.${key} 必须是受支持的学派`);
    }
    return value as SchoolType;
  }
}
