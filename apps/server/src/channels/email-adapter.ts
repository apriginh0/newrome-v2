import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import type { ChannelState } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import type { ClientService } from "../services/client-service.js";
import type { ConversationService } from "../services/conversation-service.js";
import type { NormalizedInboundMessage } from "../services/orchestrator-service.js";
import { SECRET_NAMES, type SettingsService } from "../services/settings-service.js";
import type { TemplateDispatchService } from "../services/template-dispatch-service.js";
import type { TemplateService } from "../services/template-service.js";
import {
  extractEmailAddress,
  extractPlainBody,
  isContactAllowed,
  shouldIgnoreAutomatedEmail,
} from "./email-filters.js";
import { parseRemoteTriggerEmail } from "./remote-trigger.js";
import type { ChannelAdapter, OutboundMessage, SendMessageResult } from "./types.js";

const MAX_EMAIL_SOURCE_BYTES = 5 * 1024 * 1024; // 5 MB safety cap
const MAX_EMAILS_PER_POLL = 20;

export interface ImapClientLike {
  mailbox?: { uidValidity?: bigint | number } | false;
  connect(): Promise<void>;
  logout(): Promise<void>;
  getMailboxLock(path: string): Promise<{ release(): void }>;
  search(query: Record<string, unknown>, options?: { uid?: boolean }): Promise<number[] | false>;
  fetchOne(
    uid: number,
    query: Record<string, unknown>,
    options?: { uid?: boolean },
  ): Promise<unknown>;
  on(event: string, listener: (...args: unknown[]) => void): void;
  idle?(): Promise<void>;
}

export interface SmtpTransportLike {
  verify?(): Promise<unknown>;
  sendMail(options: {
    from: string;
    to: string;
    subject: string;
    text: string;
    inReplyTo?: string;
    references?: string;
    headers?: Record<string, string>;
    attachments?: Array<{ filename: string; content: Buffer; contentType?: string }>;
  }): Promise<{ messageId?: string }>;
  close?(): void;
}

export type ImapFactory = (config: {
  host: string;
  port: number;
  secure: boolean;
  auth: { user: string; pass: string };
}) => ImapClientLike;

export type SmtpFactory = (config: {
  host: string;
  port: number;
  secure: boolean;
  auth: { user: string; pass: string };
}) => SmtpTransportLike;

interface SyncStateRow {
  account_email: string;
  mailbox: string;
  uid_validity: number | null;
  last_uid: number;
  updated_at: string;
}

function parseRawHeaderBuffer(buf: Buffer | undefined): Record<string, string> {
  if (!buf) return {};
  const map: Record<string, string> = {};
  const lines = buf.toString("utf8").split(/\r?\n/);
  let lastKey: string | null = null;
  for (const line of lines) {
    if (/^\s+/.test(line) && lastKey) {
      map[lastKey] = `${map[lastKey] ?? ""} ${line.trim()}`.trim();
      continue;
    }
    const colon = line.indexOf(":");
    if (colon <= 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();
    map[key] = val;
    lastKey = key;
  }
  return map;
}

export class EmailAdapter implements ChannelAdapter {
  readonly channel = "email" as const;
  private state: ChannelState;
  private messageHandlers: Array<(msg: NormalizedInboundMessage) => Promise<void> | void> = [];
  private statusHandlers: Array<(state: ChannelState) => void> = [];
  private imap: ImapClientLike | null = null;
  private running = false;
  private polling = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private remotePinFailures: number[] = [];

  private readonly imapFactory: ImapFactory;
  private readonly smtpFactory: SmtpFactory;

  constructor(
    private readonly db: DatabaseDriver,
    private readonly settingsService: SettingsService,
    private readonly clientService: ClientService,
    private readonly conversationService: ConversationService,
    private readonly templateService: TemplateService,
    private readonly templateDispatchService: TemplateDispatchService,
    options?: { imapFactory?: ImapFactory; smtpFactory?: SmtpFactory },
  ) {
    this.imapFactory =
      options?.imapFactory ??
      ((cfg) => new ImapFlow({ ...cfg, logger: false }) as unknown as ImapClientLike);
    this.smtpFactory =
      options?.smtpFactory ??
      ((cfg) => nodemailer.createTransport(cfg) as unknown as SmtpTransportLike);

    this.state = {
      channel: "email",
      status: "stopped",
      lastError: null,
      connectedAt: null,
      updatedAt: new Date().toISOString(),
    };
  }

  getState(): ChannelState {
    return { ...this.state };
  }

  onMessage(handler: (msg: NormalizedInboundMessage) => Promise<void> | void): void {
    this.messageHandlers.push(handler);
  }

  onStatus(handler: (state: ChannelState) => void): void {
    this.statusHandlers.push(handler);
  }

  private setStatus(status: ChannelState["status"], lastError: string | null = null): void {
    const now = new Date().toISOString();
    this.state = {
      channel: "email",
      status,
      lastError,
      connectedAt: status === "connected" ? now : this.state.connectedAt,
      updatedAt: now,
    };
    for (const handler of this.statusHandlers) {
      handler(this.getState());
    }
  }

  async testConnection(override?: {
    address?: string;
    password?: string;
    imapHost?: string;
    imapPort?: number;
    imapSecure?: boolean;
    smtpHost?: string;
    smtpPort?: number;
    smtpSecure?: boolean;
  }): Promise<{ ok: boolean; message: string }> {
    const cfg = this.settingsService.getSettings().email;
    const address = override?.address ?? cfg.address;
    const password =
      override?.password ?? this.settingsService.getSecret(SECRET_NAMES.emailPassword) ?? "";
    const imapHost = override?.imapHost ?? cfg.imapHost;
    const imapPort = override?.imapPort ?? cfg.imapPort;
    const imapSecure = override?.imapSecure ?? cfg.imapSecure;
    const smtpHost = override?.smtpHost ?? cfg.smtpHost;
    const smtpPort = override?.smtpPort ?? cfg.smtpPort;
    const smtpSecure = override?.smtpSecure ?? cfg.smtpSecure;

    if (!address || !password || !imapHost || !smtpHost) {
      return { ok: false, message: "Missing email credentials or server settings" };
    }

    const imap = this.imapFactory({
      host: imapHost,
      port: imapPort,
      secure: imapSecure,
      auth: { user: address, pass: password },
    });
    const smtp = this.smtpFactory({
      host: smtpHost,
      port: smtpPort,
      secure: smtpSecure,
      auth: { user: address, pass: password },
    });

    try {
      await imap.connect();
      await imap.logout();
      if (smtp.verify) {
        await smtp.verify();
      }
      smtp.close?.();
      return { ok: true, message: "IMAP and SMTP connections succeeded" };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.reconnectAttempts = 0;
    await this.connectImap();
  }

  async stop(): Promise<void> {
    this.running = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.imap) {
      try {
        await this.imap.logout();
      } catch {
        // ignore logout error on shutdown
      }
      this.imap = null;
    }
    this.setStatus("stopped");
  }

  private async connectImap(): Promise<void> {
    const cfg = this.settingsService.getSettings().email;
    const password = this.settingsService.getSecret(SECRET_NAMES.emailPassword);
    if (!cfg.address || !password || !cfg.imapHost) {
      this.running = false;
      this.setStatus("error", "Email credentials are not configured");
      return;
    }

    this.setStatus(this.reconnectAttempts > 0 ? "reconnecting" : "starting");
    const client = this.imapFactory({
      host: cfg.imapHost,
      port: cfg.imapPort,
      secure: cfg.imapSecure,
      auth: { user: cfg.address, pass: password },
    });

    client.on("exists", () => {
      void this.pollInbox();
    });
    client.on("close", () => {
      if (this.running) {
        this.scheduleReconnect("IMAP connection closed");
      }
    });
    client.on("error", (err) => {
      if (this.running) {
        this.scheduleReconnect(err instanceof Error ? err.message : String(err));
      }
    });

    try {
      await client.connect();
      this.imap = client;
      this.reconnectAttempts = 0;
      this.setStatus("connected");

      await this.pollInbox();
      if (this.pollTimer) clearInterval(this.pollTimer);
      this.pollTimer = setInterval(() => {
        void this.pollInbox();
      }, cfg.pollIntervalSeconds * 1000);
    } catch (error) {
      this.scheduleReconnect(error instanceof Error ? error.message : String(error));
    }
  }

  private scheduleReconnect(reason: string): void {
    if (!this.running || this.reconnectTimer) return;
    this.reconnectAttempts += 1;
    const delayMs = Math.min(300_000, 2000 * 2 ** Math.min(this.reconnectAttempts - 1, 7));
    this.setStatus("reconnecting", reason);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectImap();
    }, delayMs);
  }

  private getSyncState(accountEmail: string): SyncStateRow | undefined {
    return this.db.get<SyncStateRow>(
      "SELECT * FROM email_sync_state WHERE account_email = ?",
      accountEmail.toLowerCase(),
    );
  }

  private saveSyncState(accountEmail: string, uidValidity: number | null, lastUid: number): void {
    this.db.run(
      `INSERT INTO email_sync_state (account_email, mailbox, uid_validity, last_uid, updated_at)
       VALUES (?, 'INBOX', ?, ?, ?)
       ON CONFLICT(account_email) DO UPDATE SET
         uid_validity = excluded.uid_validity,
         last_uid = excluded.last_uid,
         updated_at = excluded.updated_at`,
      accountEmail.toLowerCase(),
      uidValidity,
      lastUid,
      new Date().toISOString(),
    );
  }

  async pollInbox(): Promise<number> {
    if (!this.imap || this.polling) return 0;
    this.polling = true;
    let processedCount = 0;
    const candidateSources: Array<{ uid: number; source: Buffer }> = [];
    let account!: string;
    let currentValidity: number | null = null;
    let lastUid = 0;
    let skippedMaxUid = 0;

    try {
      const lock = await this.imap.getMailboxLock("INBOX");
      try {
        const settings = this.settingsService.getSettings().email;
        account = settings.address.trim().toLowerCase() || "default";
        if (this.imap.mailbox && this.imap.mailbox.uidValidity !== undefined) {
          currentValidity = Number(this.imap.mailbox.uidValidity);
        }

        const saved = this.getSyncState(account);
        lastUid = saved?.last_uid ?? 0;
        if (
          currentValidity !== null &&
          saved?.uid_validity !== null &&
          saved?.uid_validity !== undefined &&
          saved.uid_validity !== currentValidity
        ) {
          // Mailbox UIDVALIDITY changed -> reset cursor safely
          lastUid = 0;
        }

        // P1 #5: On initial sync (lastUid === 0) keep `seen: false` so old already-read emails are not reprocessed;
        // once a cursor exists (lastUid > 0), query strictly by UID range so emails read on mobile aren't skipped.
        const searchQuery: Record<string, unknown> =
          lastUid > 0
            ? { uid: `${lastUid + 1}:*` }
            : { seen: false, since: new Date(Date.now() - 86_400_000) };

        // CRITICAL: Always pass `{ uid: true }` so ImapFlow returns UIDs (never sequence numbers)
        const uidsRaw = await this.imap.search(searchQuery, { uid: true });
        if (!uidsRaw || uidsRaw.length === 0) return 0;

        const uids = [...uidsRaw]
          .filter((u) => u > lastUid)
          .sort((a, b) => a - b)
          .slice(0, MAX_EMAILS_PER_POLL);

        for (const uid of uids) {
          // Step 1: Lightweight envelope + headers + size fetch before downloading full RFC822 source
          const meta = (await this.imap.fetchOne(
            uid,
            {
              uid: true,
              envelope: true,
              size: true,
              headers: [
                "message-id",
                "auto-submitted",
                "precedence",
                "list-unsubscribe",
                "x-autoreply",
                "x-auto-response-suppress",
              ],
            },
            { uid: true },
          )) as {
            size?: number;
            headers?: Buffer;
            envelope?: {
              messageId?: string;
              from?: Array<{ address?: string; name?: string }>;
            };
          } | null;

          if (!meta) {
            if (candidateSources.length === 0) skippedMaxUid = Math.max(skippedMaxUid, uid);
            continue;
          }

          const parsedHeaders = parseRawHeaderBuffer(meta.headers);
          const msgId = (meta.envelope?.messageId ?? parsedHeaders["message-id"] ?? "").trim();

          if (msgId && this.conversationService.hasProcessed("email", msgId)) {
            if (candidateSources.length === 0) skippedMaxUid = Math.max(skippedMaxUid, uid);
            continue;
          }

          if (meta.size && meta.size > MAX_EMAIL_SOURCE_BYTES) {
            if (msgId) this.conversationService.markProcessed("email", msgId);
            if (candidateSources.length === 0) skippedMaxUid = Math.max(skippedMaxUid, uid);
            continue;
          }

          const envFrom = meta.envelope?.from?.[0]?.address?.toLowerCase() ?? null;
          const isOwner = Boolean(envFrom && account && envFrom === account);
          if (!isOwner && envFrom) {
            const preCheck = shouldIgnoreAutomatedEmail(parsedHeaders, envFrom);
            if (preCheck.ignore) {
              if (msgId) this.conversationService.markProcessed("email", msgId);
              if (candidateSources.length === 0) skippedMaxUid = Math.max(skippedMaxUid, uid);
              continue;
            }
          }

          // Step 2: Fetch full RFC822 source only for candidate messages
          const fetched = (await this.imap.fetchOne(uid, { source: true }, { uid: true })) as {
            source?: Buffer;
          } | null;
          if (!fetched?.source) continue;

          candidateSources.push({ uid, source: fetched.source });
        }

        // Advance cursor only over leading skipped messages; candidate UIDs advance one-by-one after processing
        if (skippedMaxUid > lastUid) {
          this.saveSyncState(account, currentValidity, skippedMaxUid);
          lastUid = skippedMaxUid;
        }
      } finally {
        // Always release IMAP mailbox lock BEFORE running slow LLM / orchestrator pipelines
        lock.release();
      }

      for (const item of candidateSources) {
        const handled = await this.processRawEmail(item.source);
        if (handled) processedCount += 1;
        // P1 #5: Advance IMAP UID cursor only AFTER each message finishes processing
        if (item.uid > lastUid) {
          this.saveSyncState(account, currentValidity, item.uid);
          lastUid = item.uid;
        }
      }
    } finally {
      this.polling = false;
    }

    return processedCount;
  }

  async processRawEmail(rawSource: Buffer): Promise<boolean> {
    const parsed = await simpleParser(rawSource);
    const messageId = parsed.messageId?.trim();
    if (!messageId) return false;

    if (this.conversationService.hasProcessed("email", messageId)) {
      return false;
    }

    const fromHeader = parsed.from?.text ?? "";
    const fromAddress = extractEmailAddress(fromHeader);
    const subject = parsed.subject ?? "(no subject)";
    const body = extractPlainBody({ text: parsed.text, html: parsed.html });
    const settings = this.settingsService.getSettings().email;

    // 1. Check strict remote trigger from owner (exact address + secret PIN)
    if (settings.remoteTriggerEnabled && settings.address) {
      const pin = this.settingsService.getSecret(SECRET_NAMES.remoteTriggerPin);
      const trigger = parseRemoteTriggerEmail({
        fromAddress,
        ownerEmail: settings.address,
        subject,
        body,
        expectedPin: pin,
      });

      if (trigger.matched) {
        this.conversationService.markProcessed("email", messageId);
        await this.handleRemoteTrigger(settings.address, subject, messageId, trigger);
        return true;
      }
    }

    // 2. Ignore automated emails / newsletters
    const autoCheck = shouldIgnoreAutomatedEmail(
      parsed.headers as unknown as Map<string, unknown>,
      fromAddress,
    );
    if (autoCheck.ignore || !fromAddress) {
      this.conversationService.markProcessed("email", messageId);
      return false;
    }

    // 3. Apply contact filter
    const client = this.clientService.findByEmail(fromAddress);
    if (
      !isContactAllowed(
        fromAddress,
        settings.contactFilterMode,
        settings.blocklist,
        client !== null,
      )
    ) {
      this.conversationService.markProcessed("email", messageId);
      return false;
    }

    const inboundAttachments = (parsed.attachments ?? [])
      .filter(
        (att) =>
          Buffer.isBuffer(att.content) &&
          att.content.byteLength > 0 &&
          att.content.byteLength <= 10 * 1024 * 1024,
      )
      .slice(0, 10)
      .map((att, idx) => ({
        filename: att.filename || `email-anexo-${idx + 1}`,
        mimeType: att.contentType || "application/octet-stream",
        data: att.content,
      }));

    const inbound: NormalizedInboundMessage = {
      channel: "email",
      externalConversationId: fromAddress,
      externalMessageId: messageId,
      contactName: client?.name ?? parsed.from?.value[0]?.name ?? fromAddress,
      contactAddress: fromAddress,
      clientId: client?.id ?? null,
      subject,
      inReplyTo: messageId,
      referencesHeader: Array.isArray(parsed.references)
        ? [...parsed.references, messageId].join(" ")
        : parsed.references
          ? `${parsed.references} ${messageId}`
          : messageId,
      text: body,
      attachments: inboundAttachments.length > 0 ? inboundAttachments : undefined,
      timestamp: parsed.date ?? new Date(),
    };

    for (const handler of this.messageHandlers) {
      await handler(inbound);
    }
    return true;
  }

  private async handleRemoteTrigger(
    ownerEmail: string,
    subject: string,
    messageId: string,
    trigger: ReturnType<typeof parseRemoteTriggerEmail>,
  ): Promise<void> {
    const reply = async (text: string) => {
      try {
        await this.sendMessage({
          recipient: ownerEmail,
          subject: `Re: ${subject}`,
          body: text,
          inReplyTo: messageId,
          referencesHeader: messageId,
          isAutomated: true,
        });
      } catch {
        // Do not crash loop on confirmation send failure
      }
    };

    const nowMs = Date.now();
    this.remotePinFailures = this.remotePinFailures.filter((ts) => nowMs - ts < 15 * 60_000);
    if (this.remotePinFailures.length >= 5) {
      await reply(
        "Remote trigger temporarily locked after 5 failed PIN attempts. Wait 15 minutes.",
      );
      return;
    }

    if (!trigger.authorized || !trigger.triggerKey || !trigger.clientName) {
      this.remotePinFailures.push(nowMs);
      await reply(`Remote trigger rejected: ${trigger.reason ?? "unauthorized"}`);
      return;
    }
    this.remotePinFailures = [];

    const template = this.templateService.getByTriggerKey(trigger.triggerKey);
    if (!template) {
      await reply(`Remote trigger failed: template "${trigger.triggerKey}" not found.`);
      return;
    }

    const client = this.clientService.findByName(trigger.clientName);
    if (!client) {
      await reply(`Remote trigger failed: client "${trigger.clientName}" not found.`);
      return;
    }

    const channels: Array<"email" | "whatsapp"> = [];
    if (client.email) channels.push("email");
    if (client.whatsapp) channels.push("whatsapp");
    if (channels.length === 0) {
      await reply(`Remote trigger failed: client "${client.name}" has no email or WhatsApp.`);
      return;
    }

    try {
      const logs = await this.templateDispatchService.dispatch({
        templateId: template.id,
        clientIds: [client.id],
        channels,
        variables: trigger.variables,
        source: "remote_email",
      });
      const summary = logs.map((l) => `- ${l.channel} (${l.recipient}): ${l.status}`).join("\n");
      await reply(`Template "${template.triggerKey}" processed for ${client.name}:\n${summary}`);
    } catch (error) {
      await reply(
        `Remote trigger failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  async sendMessage(payload: OutboundMessage): Promise<SendMessageResult> {
    const cfg = this.settingsService.getSettings().email;
    const password = this.settingsService.getSecret(SECRET_NAMES.emailPassword);
    if (!cfg.address || !password || !cfg.smtpHost) {
      throw new Error("SMTP settings are incomplete");
    }

    const transport = this.smtpFactory({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpSecure,
      auth: { user: cfg.address, pass: password },
    });

    const headers: Record<string, string> =
      payload.isAutomated !== false
        ? {
            "Auto-Submitted": "auto-replied",
            "X-Auto-Response-Suppress": "All",
          }
        : {};

    try {
      const result = await transport.sendMail({
        from: cfg.address,
        to: payload.recipient,
        subject: payload.subject ?? "NewRome Assistant",
        text: payload.body,
        inReplyTo: payload.inReplyTo ?? undefined,
        references: payload.referencesHeader ?? undefined,
        headers,
        attachments: payload.attachment
          ? [
              {
                filename: payload.attachment.filename,
                content: payload.attachment.data,
                contentType: payload.attachment.mimeType,
              },
            ]
          : undefined,
      });
      return { externalId: result.messageId };
    } finally {
      transport.close?.();
    }
  }
}
