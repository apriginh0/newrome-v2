export interface DebouncedAttachment {
  filename: string;
  mimeType: string;
  data: Buffer;
}

export interface DebouncedItem {
  messageId: string;
  text: string;
  contactName: string;
  contactAddress: string;
  clientId: string | null;
  mediaType?: string | null;
  attachments?: DebouncedAttachment[];
  forceEscalateToHuman?: boolean;
  timestamp: Date;
}

export interface MergedDebouncedMessage {
  externalConversationId: string;
  externalMessageId: string;
  combinedText: string;
  messageIds: string[];
  contactName: string;
  contactAddress: string;
  clientId: string | null;
  mediaType: string | null;
  attachments: DebouncedAttachment[];
  forceEscalateToHuman: boolean;
  timestamp: Date;
}

export class MessageDebouncer {
  private readonly buffers = new Map<string, { timer: NodeJS.Timeout; items: DebouncedItem[] }>();

  constructor(
    private readonly getWindowMs: () => number,
    private readonly onFlush: (merged: MergedDebouncedMessage) => Promise<void> | void,
  ) {}

  enqueue(conversationKey: string, item: DebouncedItem): void {
    const windowMs = Math.max(0, this.getWindowMs());
    if (windowMs === 0) {
      void this.emit(conversationKey, [item]);
      return;
    }

    const existing = this.buffers.get(conversationKey);
    if (existing) {
      clearTimeout(existing.timer);
      existing.items.push(item);
      existing.timer = setTimeout(() => {
        void this.flush(conversationKey);
      }, windowMs);
      return;
    }

    const timer = setTimeout(() => {
      void this.flush(conversationKey);
    }, windowMs);
    this.buffers.set(conversationKey, { timer, items: [item] });
  }

  async flush(conversationKey: string): Promise<void> {
    const entry = this.buffers.get(conversationKey);
    if (!entry) return;
    clearTimeout(entry.timer);
    this.buffers.delete(conversationKey);
    await this.emit(conversationKey, entry.items);
  }

  cancelAll(): void {
    for (const entry of this.buffers.values()) {
      clearTimeout(entry.timer);
    }
    this.buffers.clear();
  }

  pendingCount(): number {
    return this.buffers.size;
  }

  private async emit(conversationKey: string, items: DebouncedItem[]): Promise<void> {
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;

    const merged: MergedDebouncedMessage = {
      externalConversationId: conversationKey,
      externalMessageId: last.messageId,
      combinedText: items
        .map((i) => i.text.trim())
        .filter(Boolean)
        .join("\n"),
      messageIds: items.map((i) => i.messageId),
      contactName: last.contactName || first.contactName,
      contactAddress: last.contactAddress || first.contactAddress,
      clientId: last.clientId ?? first.clientId,
      mediaType: items.find((i) => i.mediaType)?.mediaType ?? null,
      attachments: items.flatMap((i) => i.attachments ?? []),
      forceEscalateToHuman: items.some((i) => i.forceEscalateToHuman),
      timestamp: last.timestamp,
    };

    await this.onFlush(merged);
  }
}
