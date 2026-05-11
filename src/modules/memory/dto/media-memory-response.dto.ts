import type { MediaMemoryType } from '../entities/user-media-memory.entity';

export interface MediaMemoryResponseDto {
  id: string;
  userId: string;
  conversationId: string | null;
  messageId: string | null;
  mediaType: MediaMemoryType;
  ossUrl: string;
  caption: string | null;
  relationText: string | null;
  ocrText: string | null;
  tagsJson: unknown[];
  createdAt: Date;
  updatedAt: Date;
}
