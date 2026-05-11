import { ToolCallDto } from './tool-call.dto';

export interface AgentUsageDto {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  toolCalls: number;
}

export interface ThinkingEventDto {
  type: 'thinking';
  content: string;
}

export interface ToolCallEventDto {
  type: 'tool_call';
  toolCall: ToolCallDto;
}

export interface ToolResultEventDto {
  type: 'tool_result';
  name: string;
  summary: string;
}

export interface TokenEventDto {
  type: 'token';
  content: string;
}

export interface DoneEventDto {
  type: 'done';
  usage: AgentUsageDto;
}

export interface ErrorEventDto {
  type: 'error';
  message: string;
}

export type AgentEventDto =
  | ThinkingEventDto
  | ToolCallEventDto
  | ToolResultEventDto
  | TokenEventDto
  | DoneEventDto
  | ErrorEventDto;
