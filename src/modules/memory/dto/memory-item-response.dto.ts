import {
  MemoryItemStatus,
  MemoryItemType,
} from '../entities/user-memory-item.entity';

export interface MemoryItemResponseDto {
  id: string;
  userId: string;
  memoryType: MemoryItemType;
  status: MemoryItemStatus;
  title: string | null;
  content: string;
  jsonPayload: Record<string, unknown>;
  confidence: number;
  sourceMessageId: string | null;
  sourceConversationId: string | null;
  validFrom: Date | null;
  validTo: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
