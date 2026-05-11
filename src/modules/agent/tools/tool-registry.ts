import { Injectable } from '@nestjs/common';
import { ToolDefinition } from '../../ai/providers/ai-provider.interface';
import { AgentTool } from '../interfaces/tool.interface';
import { KnowledgeSearchTool } from './knowledge-search.tool';
import { SymbolExtractTool } from './symbol-extract.tool';
import { SchoolInterpretTool } from './school-interpret.tool';
import { DreamSummaryTool } from './dream-summary.tool';

@Injectable()
export class ToolRegistry {
  private readonly tools = new Map<string, AgentTool>();

  constructor(
    knowledgeSearchTool: KnowledgeSearchTool,
    symbolExtractTool: SymbolExtractTool,
    schoolInterpretTool: SchoolInterpretTool,
    dreamSummaryTool: DreamSummaryTool,
  ) {
    [
      knowledgeSearchTool,
      symbolExtractTool,
      schoolInterpretTool,
      dreamSummaryTool,
    ].forEach((tool) => this.register(tool));
  }

  register(tool: AgentTool): void {
    this.tools.set(tool.name, tool);
  }

  getAll(): AgentTool[] {
    return [...this.tools.values()];
  }

  getByName(name: string): AgentTool | undefined {
    return this.tools.get(name);
  }

  toOpenAITools(): ToolDefinition[] {
    return this.getAll().map((tool) => tool.toDefinition());
  }
}
