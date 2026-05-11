import { ToolDefinition } from '../../ai/providers/ai-provider.interface';

export interface AgentToolExecutionResult {
  content: string;
  summary: string;
  sources?: Record<string, unknown>[];
}

export interface AgentTool {
  readonly name: string;
  readonly description: string;
  readonly parameters: Record<string, unknown>;
  execute(args: Record<string, unknown>): Promise<AgentToolExecutionResult>;
  toDefinition(): ToolDefinition;
}
