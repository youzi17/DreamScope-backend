import { Message } from '../entities/message.entity';

export interface MessageListResponse {
  conversationId: string;
  items: Message[];
}
