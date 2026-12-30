import type { ChannelState, ChannelType } from "@newrome/shared";
import type { NormalizedInboundMessage } from "../services/orchestrator-service.js";

export interface OutboundAttachment {
  filename: string;
  mimeType: string;
  data: Buffer;
}

export interface OutboundMessage {
  recipient: string;
  body: string;
  subject?: string | null;
  inReplyTo?: string | null;
  referencesHeader?: string | null;
  conversationId?: string | null;
  isAutomated?: boolean;
  attachment?: OutboundAttachment | null;
}

export interface SendMessageResult {
  externalId?: string;
}

export interface ChannelAdapter {
  readonly channel: ChannelType;
  getState(): ChannelState;
  start(): Promise<void>;
  stop(): Promise<void>;
  sendMessage(payload: OutboundMessage): Promise<SendMessageResult>;
  onMessage(handler: (msg: NormalizedInboundMessage) => Promise<void> | void): void;
  onStatus(handler: (state: ChannelState) => void): void;
}
