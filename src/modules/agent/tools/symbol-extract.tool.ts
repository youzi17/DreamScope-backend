import { Injectable } from '@nestjs/common';
import { AiService } from '../../ai/ai.service';
import {
  SYMBOL_EXTRACTION_PROMPT,
  SymbolExtractionResult,
} from '../../ai/dto/structured-output.dto';
import {
  AgentTool,
  AgentToolExecutionResult,
} from '../interfaces/tool.interface';
import { ToolDefinition } from '../../ai/providers/ai-provider.interface';
import { readRequiredString } from './tool-utils';

@Injectable()
export class SymbolExtractTool implements AgentTool {
  readonly name = 'symbol_extract';
  readonly description =
    '从梦境原文中提取关键象征，适合在开始解析前识别重要意象。';
  readonly parameters: Record<string, unknown> = {
    type: 'object',
    properties: {
      dreamContent: {
        type: 'string',
        description: '原始梦境文本',
      },
    },
    required: ['dreamContent'],
    additionalProperties: false,
  };

  constructor(private readonly aiService: AiService) {}

  async execute(
    args: Record<string, unknown>,
  ): Promise<AgentToolExecutionResult> {
    const dreamContent = readRequiredString(this.name, args, 'dreamContent');
    const result = await this.aiService.chatStructured<SymbolExtractionResult>(
      [
        { role: 'system', content: SYMBOL_EXTRACTION_PROMPT },
        { role: 'user', content: dreamContent },
      ],
      'symbol extraction',
    );

    return {
      content: JSON.stringify(result.data, null, 2),
      summary: `提取到 ${result.data.symbols.length} 个象征`,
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
