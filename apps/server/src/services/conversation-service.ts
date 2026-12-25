import { nanoid } from "nanoid";
import type { ChannelType, Conversation, DeliveryStatus, Message } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";

interface ConversationRow {
  id: string;
  channel: ChannelType;
  external_id: string;
  client_id: string | null;
  contact_name: string;
  contact_address: string;
  last_subject: string | null;
  human_paused_until: string | null;
  last_message_at: string;
  created_at: string;
  updated_at: string;
}

interface MessageRow {
  id: string;
  conversation_id: string;
  channel: ChannelType;
  direction: "inbound" | "outbound";
  sender: string;
  body: string;
  media_type: string | null;
  external_message_id: string | null;
  is_simulation: number;
  delivery_status: DeliveryStatus;
  queue_item_id: string | null;
  actor_name?: string | null;
  created_at: string;
}

function mapConversation(row: ConversationRow): Conversation {
  return {
    id: row.id,
    channel: row.channel,
    externalId: row.external_id,
    clientId: row.client_id,
    contactName: row.contact_name,
    contactAddress: row.contact_address,
    lastSubject: row.last_subject ?? null,
    humanPausedUntil: row.human_paused_until,
    lastMessageAt: row.last_message_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapMessage(row: MessageRow): Message {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    channel: row.channel,
    direction: row.direction,
    sender: row.sender,
    body: row.body,
    mediaType: row.media_type,
    externalMessageId: row.external_message_id,
    isSimulation: row.is_simulation === 1,
    deliveryStatus: row.delivery_status ?? "sent",
    queueItemId: row.queue_item_id ?? null,
    actorName: row.actor_name ?? null,
    createdAt: row.created_at,
  };
}

export class ConversationService {
  constructor(private readonly db: DatabaseDriver) {}

  list(options?: {
    channel?: ChannelType;
    search?: string;
    limit?: number;
    offset?: number;
  }): Conversation[] {
    const clauses: string[] = [];
    const params: Array<string | number> = [];
    if (options?.channel) {
      clauses.push("channel = ?");
      params.push(options.channel);
    }
    if (options?.search?.trim()) {
      const pattern = `%${options.search.trim().toLowerCase()}%`;
      clauses.push("(lower(contact_name) LIKE ? OR lower(contact_address) LIKE ?)");
      params.push(pattern, pattern);
    }
    const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
    const limit = Math.min(1000, Math.max(1, options?.limit ?? 200));
    const offset = Math.max(0, options?.offset ?? 0);
    return this.db
      .all<ConversationRow>(
        `SELECT * FROM conversations ${where} ORDER BY last_message_at DESC LIMIT ? OFFSET ?`,
        ...params,
        limit,
        offset,
      )
      .map(mapConversation);
  }

  getById(id: string): Conversation | null {
    const row = this.db.get<ConversationRow>("SELECT * FROM conversations WHERE id = ?", id);
    return row ? mapConversation(row) : null;
  }

  findByExternal(channel: ChannelType, externalId: string): Conversation | null {
    const row = this.db.get<ConversationRow>(
      "SELECT * FROM conversations WHERE channel = ? AND external_id = ?",
      channel,
      externalId,
    );
    return row ? mapConversation(row) : null;
  }

  upsertConversation(input: {
    channel: ChannelType;
    externalId: string;
    clientId?: string | null;
    contactName: string;
    contactAddress: string;
    lastSubject?: string | null;
    timestamp?: string;
  }): Conversation {
    const now = input.timestamp ?? new Date().toISOString();
    const cleanSubject = input.lastSubject?.trim() ? input.lastSubject.trim() : null;
    const existing = this.findByExternal(input.channel, input.externalId);
    if (existing) {
      this.db.run(
        `UPDATE conversations
         SET client_id = COALESCE(?, client_id),
             contact_name = ?,
             contact_address = ?,
             last_subject = COALESCE(?, last_subject),
             last_message_at = ?,
             updated_at = ?
         WHERE id = ?`,
        input.clientId ?? null,
        input.contactName,
        input.contactAddress,
        cleanSubject,
        now,
        now,
        existing.id,
      );
      return this.getById(existing.id) ?? existing;
    }

    const id = nanoid();
    this.db.run(
      `INSERT INTO conversations
       (id, channel, external_id, client_id, contact_name, contact_address, last_subject, human_paused_until, last_message_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)`,
      id,
      input.channel,
      input.externalId,
      input.clientId ?? null,
      input.contactName,
      input.contactAddress,
      cleanSubject,
      now,
      now,
      now,
    );
    const created = this.getById(id);
    if (!created) {
      throw new Error("Failed to create conversation");
    }
    return created;
  }

  addMessage(input: {
    conversationId: string;
    channel: ChannelType;
    direction: "inbound" | "outbound";
    sender: string;
    body: string;
    mediaType?: string | null;
    externalMessageId?: string | null;
    isSimulation?: boolean;
    deliveryStatus?: DeliveryStatus;
    queueItemId?: string | null;
    actorName?: string | null;
    createdAt?: string;
  }): Message {
    const id = nanoid();
    const createdAt = input.createdAt ?? new Date().toISOString();
    const deliveryStatus: DeliveryStatus = input.deliveryStatus ?? "sent";
    this.db.run(
      `INSERT INTO messages
       (id, conversation_id, channel, direction, sender, body, media_type, external_message_id, is_simulation, delivery_status, queue_item_id, actor_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      input.conversationId,
      input.channel,
      input.direction,
      input.sender,
      input.body,
      input.mediaType ?? null,
      input.externalMessageId ?? null,
      input.isSimulation ? 1 : 0,
      deliveryStatus,
      input.queueItemId ?? null,
      input.actorName ?? null,
      createdAt,
    );
    this.db.run(
      "UPDATE conversations SET last_message_at = ?, updated_at = ? WHERE id = ?",
      createdAt,
      createdAt,
      input.conversationId,
    );
    const row = this.db.get<MessageRow>("SELECT * FROM messages WHERE id = ?", id);
    if (!row) {
      throw new Error("Failed to read inserted message");
    }
    return mapMessage(row);
  }

  updateMessageDeliveryStatus(queueItemId: string, status: DeliveryStatus): Message | null {
    this.db.run(
      "UPDATE messages SET delivery_status = ? WHERE queue_item_id = ?",
      status,
      queueItemId,
    );
    const row = this.db.get<MessageRow>(
      "SELECT * FROM messages WHERE queue_item_id = ?",
      queueItemId,
    );
    return row ? mapMessage(row) : null;
  }

  getLatestInboundExternalId(conversationId: string): string | null {
    const row = this.db.get<{ external_message_id: string | null }>(
      `SELECT external_message_id FROM messages
       WHERE conversation_id = ? AND direction = 'inbound' AND external_message_id IS NOT NULL
       ORDER BY created_at DESC LIMIT 1`,
      conversationId,
    );
    return row?.external_message_id ?? null;
  }

  getMessages(conversationId: string, limit = 100, options?: { before?: string }): Message[] {
    const clamped = Math.max(1, Math.min(500, limit));
    if (options?.before) {
      return this.db
        .all<MessageRow>(
          `SELECT * FROM (
             SELECT rowid AS _rowid, * FROM messages
             WHERE conversation_id = ? AND created_at < ?
             ORDER BY created_at DESC, rowid DESC
             LIMIT ?
           ) ORDER BY created_at ASC, _rowid ASC`,
          conversationId,
          options.before,
          clamped,
        )
        .map(mapMessage);
    }
    return this.db
      .all<MessageRow>(
        `SELECT * FROM (
           SELECT rowid AS _rowid, * FROM messages
           WHERE conversation_id = ?
           ORDER BY created_at DESC, rowid DESC
           LIMIT ?
         ) ORDER BY created_at ASC, _rowid ASC`,
        conversationId,
        clamped,
      )
      .map(mapMessage);
  }

  getRecentHistoryForAI(
    conversationId: string,
    limit = 10,
  ): Array<{ role: "user" | "assistant"; content: string }> {
    const rows = this.db.all<MessageRow>(
      `SELECT * FROM (
         SELECT * FROM messages
         WHERE conversation_id = ? AND is_simulation = 0 AND delivery_status != 'failed' AND delivery_status != 'cancelled'
         ORDER BY created_at DESC
         LIMIT ?
       ) ORDER BY created_at ASC`,
      conversationId,
      limit,
    );
    return rows.map((row) => ({
      role: row.direction === "inbound" ? "user" : "assistant",
      content: row.body,
    }));
  }

  pauseForHuman(conversationId: string, minutes: number, now = new Date()): Conversation | null {
    const until = new Date(now.getTime() + minutes * 60_000).toISOString();
    this.db.transaction(() => {
      this.db.run(
        "UPDATE conversations SET human_paused_until = ?, updated_at = ? WHERE id = ?",
        until,
        now.toISOString(),
        conversationId,
      );
      // P0.4: Cancel any pending automated outbound messages for this conversation once a human takes over
      const pendingAutoIds = this.db
        .all<{ id: string }>(
          "SELECT id FROM outbound_queue WHERE conversation_id = ? AND status = 'queued' AND is_automated = 1",
          conversationId,
        )
        .map((r) => r.id);
      if (pendingAutoIds.length > 0) {
        this.db.run(
          "UPDATE outbound_queue SET status = 'cancelled', last_error = 'Cancelled due to human handoff' WHERE conversation_id = ? AND status = 'queued' AND is_automated = 1",
          conversationId,
        );
        for (const qId of pendingAutoIds) {
          this.db.run(
            "UPDATE messages SET delivery_status = 'cancelled' WHERE queue_item_id = ?",
            qId,
          );
        }
      }
    });
    return this.getById(conversationId);
  }

  resumeAutomation(conversationId: string): Conversation | null {
    const now = new Date().toISOString();
    this.db.run(
      "UPDATE conversations SET human_paused_until = NULL, updated_at = ? WHERE id = ?",
      now,
      conversationId,
    );
    return this.getById(conversationId);
  }

  isHumanPaused(conversationId: string, now = new Date()): boolean {
    const conv = this.getById(conversationId);
    if (!conv || !conv.humanPausedUntil) {
      return false;
    }
    return new Date(conv.humanPausedUntil).getTime() > now.getTime();
  }

  hasProcessed(channel: ChannelType, externalMessageId: string): boolean {
    const row = this.db.get<{ external_message_id: string }>(
      "SELECT external_message_id FROM message_dedup WHERE channel = ? AND external_message_id = ?",
      channel,
      externalMessageId,
    );
    return row !== undefined;
  }

  markProcessed(channel: ChannelType, externalMessageId: string): void {
    this.db.run(
      `INSERT OR IGNORE INTO message_dedup (channel, external_message_id, processed_at)
       VALUES (?, ?, ?)`,
      channel,
      externalMessageId,
      new Date().toISOString(),
    );
  }
}
