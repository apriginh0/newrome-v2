import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import nodemailer from "nodemailer";
import type { ChannelState } from "@newrome/shared";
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

export interface ImapClientLike {
  connect(): Promise<void>;
  logout(): Promise<void>;
  getMailboxLock(path: string): Promise<{ release(): void }>;
  search(query: { seen: boolean }): Promise<number[] | false>;
  fetchOne(uid: number, query: { source: boolean }, options?: { uid?: boolean }): Promise<unknown>;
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

export class EmailAdapter implements ChannelAdapter {
  readonly channel = "email" as const;
  private state: ChannelState;
  private messageHandlers: Array<(msg: NormalizedInboundMessage) => Promise<void> | void> = [];
  private statusHandlers: Array<(state: ChannelState) => void> = [];
  private imap: ImapClientLike | null = null;
  private running = false;
  private pollTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;

  private readonly imapFactory: ImapFactory;
  private readonly smtpFactory: SmtpFactory;

  constructor(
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

  async pollInbox(): Promise<number> {
    if (!this.imap) return 0;
    let processedCount = 0;
    const lock = await this.imap.getMailboxLock("INBOX");
    try {
      const uids = await this.imap.search({ seen: false });
      if (!uids || uids.length === 0) return 0;

      for (const uid of uids) {
        const fetched = (await this.imap.fetchOne(uid, { source: true }, { uid: true })) as {
          source?: Buffer;
        } | null;
        if (!fetched?.source) continue;
        const handled = await this.processRawEmail(fetched.source);
        if (handled) processedCount += 1;
      }
    } finally {
      lock.release();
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
        });
      } catch {
        // Do not crash loop on confirmation send failure
      }
    };

    if (!trigger.authorized || !trigger.triggerKey || !trigger.clientName) {
      await reply(`Remote trigger rejected: ${trigger.reason ?? "unauthorized"}`);
      return;
    }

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

    try {
      const result = await transport.sendMail({
        from: cfg.address,
        to: payload.recipient,
        subject: payload.subject ?? "NewRome Assistant",
        text: payload.body,
        inReplyTo: payload.inReplyTo ?? undefined,
        references: payload.referencesHeader ?? undefined,
      });
      return { externalId: result.messageId };
    } finally {
      transport.close?.();
    }
  }
}
