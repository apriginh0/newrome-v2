import { nanoid } from "nanoid";
import type { ChannelType, DeliveryStatus } from "@newrome/shared";
import type { DatabaseDriver } from "../../db/driver.js";
import type { SettingsService } from "../../services/settings-service.js";

export interface OutboundQueueRow {
  id: string;
  channel: ChannelType;
  recipient: string;
  subject: string | null;
  body: string;
  in_reply_to: string | null;
  references_header: string | null;
  conversation_id: string | null;
  attachment_file_id?: string | null;
  is_automated: number;
  status: DeliveryStatus;
  attempts: number;
  next_attempt_at: string;
  last_error: string | null;
  created_at: string;
  sent_at: string | null;
}

export interface QueueSendHooks {
  sendWhatsApp: (
    recipient: string,
    body: string,
    options?: {
      sendComposing?: boolean;
      delayMs?: number;
      attachmentFileId?: string | null;
    },
  ) => Promise<void>;
  sendEmail: (payload: {
    recipient: string;
    subject: string | null;
    body: string;
    inReplyTo: string | null;
    referencesHeader: string | null;
    isAutomated: boolean;
    attachmentFileId?: string | null;
  }) => Promise<void>;
}

export class OutboundQueueWorker {
  private timer: NodeJS.Timeout | null = null;
  private processing = false;

  constructor(
    private readonly db: DatabaseDriver,
    private readonly settingsService: SettingsService,
    private readonly hooks: QueueSendHooks,
    private readonly options?: {
      pollIntervalMs?: number;
      sleepFn?: (ms: number) => Promise<void>;
      nowFn?: () => number;
      onStatusChange?: (queueId: string, status: DeliveryStatus, error?: string | null) => void;
    },
  ) {}

  /**
   * P1 #4 (at-most-once): Because items transition to `sending` ONLY immediately before the
   * actual network call (after anti-ban delays), any item still in `sending` after a crash
   * has an unknown delivery state and MUST NOT be automatically resent (prevents duplicates).
   */
  recoverStuckItems(): number {
    const stuck = this.db
      .all<{ id: string }>("SELECT id FROM outbound_queue WHERE status = 'sending'")
      .map((r) => r.id);
    if (stuck.length === 0) return 0;

    const reason =
      "Delivery interrupted during network send (at-most-once — verify before resending)";
    const changes = this.db.run(
      "UPDATE outbound_queue SET status = 'failed', last_error = ? WHERE status = 'sending'",
      reason,
    ).changes;
    for (const id of stuck) {
      this.options?.onStatusChange?.(id, "failed", reason);
    }
    return changes;
  }

  enqueue(input: {
    channel: ChannelType;
    recipient: string;
    body: string;
    subject?: string | null;
    inReplyTo?: string | null;
    referencesHeader?: string | null;
    conversationId?: string | null;
    attachmentFileId?: string | null;
    isAutomated?: boolean;
  }): string {
    const id = nanoid();
    const now = new Date(this.now()).toISOString();
    const isAutomated = input.isAutomated === false ? 0 : 1;
    this.db.run(
      `INSERT INTO outbound_queue
       (id, channel, recipient, subject, body, in_reply_to, references_header, conversation_id, attachment_file_id, is_automated, status, attempts, next_attempt_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', 0, ?, ?)`,
      id,
      input.channel,
      input.recipient,
      input.subject ?? null,
      input.body,
      input.inReplyTo ?? null,
      input.referencesHeader ?? null,
      input.conversationId ?? null,
      input.attachmentFileId ?? null,
      isAutomated,
      now,
      now,
    );
    return id;
  }

  start(): void {
    if (this.timer) return;
    this.recoverStuckItems();
    const interval = this.options?.pollIntervalMs ?? 1500;
    this.timer = setInterval(() => {
      void this.processNext();
    }, interval);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  canSendWhatsAppNow(): boolean {
    const cfg = this.settingsService.getSettings().whatsapp;
    const now = this.now();
    const minCutoff = new Date(now - 60_000).toISOString();
    const hourCutoff = new Date(now - 3_600_000).toISOString();
    const dayCutoff = new Date(now - 86_400_000).toISOString();

    const lastMinute =
      this.db.get<{ cnt: number }>(
        "SELECT count(*) as cnt FROM outbound_queue WHERE channel = 'whatsapp' AND status = 'sent' AND sent_at >= ?",
        minCutoff,
      )?.cnt ?? 0;
    const lastHour =
      this.db.get<{ cnt: number }>(
        "SELECT count(*) as cnt FROM outbound_queue WHERE channel = 'whatsapp' AND status = 'sent' AND sent_at >= ?",
        hourCutoff,
      )?.cnt ?? 0;
    const lastDay =
      this.db.get<{ cnt: number }>(
        "SELECT count(*) as cnt FROM outbound_queue WHERE channel = 'whatsapp' AND status = 'sent' AND sent_at >= ?",
        dayCutoff,
      )?.cnt ?? 0;

    return (
      lastMinute < cfg.maxMessagesPerMinute &&
      lastHour < cfg.maxMessagesPerHour &&
      lastDay < (cfg.maxMessagesPerDay ?? 500)
    );
  }

  private isConversationHumanPaused(conversationId: string | null): boolean {
    if (!conversationId) return false;
    const row = this.db.get<{ human_paused_until: string | null }>(
      "SELECT human_paused_until FROM conversations WHERE id = ?",
      conversationId,
    );
    if (!row?.human_paused_until) return false;
    return new Date(row.human_paused_until).getTime() > this.now();
  }

  async processNext(): Promise<boolean> {
    if (this.processing) return false;
    const settings = this.settingsService.getSettings();
    if (settings.operation.panicPaused) {
      return false;
    }

    const nowIso = new Date(this.now()).toISOString();
    // P1 #3: Avoid head-of-line blocking — when WhatsApp is rate-limited, still dispatch queued emails
    const waAllowed = this.canSendWhatsAppNow();
    const item = waAllowed
      ? this.db.get<OutboundQueueRow>(
          `SELECT * FROM outbound_queue
           WHERE status = 'queued' AND next_attempt_at <= ?
           ORDER BY created_at ASC
           LIMIT 1`,
          nowIso,
        )
      : this.db.get<OutboundQueueRow>(
          `SELECT * FROM outbound_queue
           WHERE status = 'queued' AND channel != 'whatsapp' AND next_attempt_at <= ?
           ORDER BY created_at ASC
           LIMIT 1`,
          nowIso,
        );
    if (!item) return false;

    // P0.4: Cancel automated items if human handoff became active for this conversation
    if (item.is_automated !== 0 && this.isConversationHumanPaused(item.conversation_id)) {
      const reason = "Cancelled due to human handoff";
      this.db.run(
        "UPDATE outbound_queue SET status = 'cancelled', last_error = ? WHERE id = ?",
        reason,
        item.id,
      );
      this.options?.onStatusChange?.(item.id, "cancelled", reason);
      return false;
    }

    this.processing = true;

    try {
      let delayMs = 0;
      if (item.channel === "whatsapp") {
        const waCfg = settings.whatsapp;
        const minDelay = Math.min(waCfg.minDelayMs, waCfg.maxDelayMs);
        const maxDelay = Math.max(waCfg.minDelayMs, waCfg.maxDelayMs);
        delayMs =
          maxDelay > minDelay
            ? Math.floor(minDelay + Math.random() * (maxDelay - minDelay))
            : minDelay;

        // Keep status='queued' while waiting for anti-ban delay so crashes before network I/O don't lose items
        if (delayMs > 0) {
          await this.sleep(delayMs);
        }
      }

      // P0.4: Re-check panic (for BOTH WhatsApp and Email) and human handoff immediately before sending
      if (this.settingsService.getSettings().operation.panicPaused) {
        const reason = "Panic pause activated";
        this.db.run(
          "UPDATE outbound_queue SET status = 'cancelled', last_error = ? WHERE id = ?",
          reason,
          item.id,
        );
        this.options?.onStatusChange?.(item.id, "cancelled", reason);
        return false;
      }
      if (item.is_automated !== 0 && this.isConversationHumanPaused(item.conversation_id)) {
        const reason = "Cancelled due to human handoff";
        this.db.run(
          "UPDATE outbound_queue SET status = 'cancelled', last_error = ? WHERE id = ?",
          reason,
          item.id,
        );
        this.options?.onStatusChange?.(item.id, "cancelled", reason);
        return false;
      }

      // Transition to 'sending' immediately before the actual network call (at-most-once boundary)
      this.db.run(
        "UPDATE outbound_queue SET status = 'sending', attempts = attempts + 1 WHERE id = ?",
        item.id,
      );
      this.options?.onStatusChange?.(item.id, "sending");

      if (item.channel === "whatsapp") {
        await this.hooks.sendWhatsApp(item.recipient, item.body, {
          sendComposing: settings.whatsapp.sendComposing,
          delayMs,
          ...(item.attachment_file_id ? { attachmentFileId: item.attachment_file_id } : {}),
        });
      } else {
        await this.hooks.sendEmail({
          recipient: item.recipient,
          subject: item.subject,
          body: item.body,
          inReplyTo: item.in_reply_to,
          referencesHeader: item.references_header,
          isAutomated: item.is_automated !== 0,
          ...(item.attachment_file_id ? { attachmentFileId: item.attachment_file_id } : {}),
        });
      }

      this.db.run(
        "UPDATE outbound_queue SET status = 'sent', sent_at = ? WHERE id = ?",
        new Date(this.now()).toISOString(),
        item.id,
      );
      this.options?.onStatusChange?.(item.id, "sent", null);
      return true;
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error);
      // P1 #4: Fail without silent auto-retry on network ambiguity so messages are never duplicated
      this.db.run(
        "UPDATE outbound_queue SET status = 'failed', last_error = ? WHERE id = ?",
        errMsg,
        item.id,
      );
      this.options?.onStatusChange?.(item.id, "failed", errMsg);
      return false;
    } finally {
      this.processing = false;
    }
  }

  private now(): number {
    return this.options?.nowFn ? this.options.nowFn() : Date.now();
  }

  private async sleep(ms: number): Promise<void> {
    if (this.options?.sleepFn) {
      await this.options.sleepFn(ms);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}
