export interface ConversationSummaryResponseDto {
  id: string;
  conversationId: string;
  dreamId: string | null;
  userId: string;
  summaryText: string;
  summaryJson: Record<string, unknown>;
  coveredMessageCount: number;
  version: number;
  updatedBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}
