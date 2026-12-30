import path from "node:path";
import { Boom } from "@hapi/boom";
import {
  DisconnectReason,
  downloadMediaMessage,
  extractMessageContent,
  makeWASocket,
  useSqliteAuthState,
  type WAMessage,
} from "baileys";
import pino from "pino";
import qrcode from "qrcode";
import type { ChannelState } from "@newrome/shared";
import { ensureSecureDir, ensureSecureFile } from "../../paths.js";
import { isContactAllowed } from "../email-filters.js";
import type { ChannelAdapter, OutboundMessage, SendMessageResult } from "../types.js";
import type { ClientService } from "../../services/client-service.js";
import type { ConversationService } from "../../services/conversation-service.js";
import type { NormalizedInboundMessage } from "../../services/orchestrator-service.js";
import type { SettingsService } from "../../services/settings-service.js";
import type { AudioTranscriber } from "./audio-transcriber.js";
import { resolveContactIdentifier, shouldIgnoreJid, toWhatsappJid } from "./jid-utils.js";
import { MessageDebouncer } from "./message-debouncer.js";
import { parseMobileApprovalCommand } from "./mobile-approval.js";

const STALE_MESSAGE_THRESHOLD_MS = 30 * 60_000; // 30 minutes

export interface BaileysSocketLike {
  ev: {
    on(event: string, listener: (...args: unknown[]) => void): void;
  };
  sendMessage(
    jid: string,
    content:
      { text: string } | { document: Buffer; mimetype: string; fileName: string; caption?: string },
  ): Promise<{ key?: { id?: string | null } } | undefined>;
  sendPresenceUpdate?(type: "composing" | "paused", jid: string): Promise<void>;
  end?(error?: Error): void;
  logout?(): Promise<void>;
  user?: { id?: string | null };
}

export type BaileysSocketFactory = (options: { authDbPath: string }) => Promise<{
  socket: BaileysSocketLike;
  saveCreds: () => Promise<void>;
  closeAuth?: () => void;
}>;

export interface MobileApprovalHandler {
  (command: { action: "approve" | "reject"; code: string }): Promise<string | null>;
}

const defaultSocketFactory: BaileysSocketFactory = async ({ authDbPath }) => {
  if (authDbPath !== ":memory:") {
    ensureSecureDir(path.dirname(authDbPath));
  }
  const { state, saveCreds, close } = await useSqliteAuthState({
    dbPath: authDbPath,
    driver: "node:sqlite",
  });
  if (authDbPath !== ":memory:") {
    ensureSecureFile(authDbPath);
  }
  const socket = makeWASocket({
    auth: state,
    logger: pino({ level: "silent" }),
    printQRInTerminal: false,
  }) as unknown as BaileysSocketLike;
  return { socket, saveCreds, closeAuth: close };
};

export function extractTextFromWaMessage(msg: WAMessage): {
  text: string;
  mediaType: string | null;
  isAudio: boolean;
  attachmentMeta?: { filename: string; mimeType: string } | null;
} {
  const content = extractMessageContent(msg.message);
  if (!content) {
    return { text: "", mediaType: null, isAudio: false, attachmentMeta: null };
  }
  if (typeof content.conversation === "string" && content.conversation) {
    return { text: content.conversation, mediaType: null, isAudio: false, attachmentMeta: null };
  }
  if (content.extendedTextMessage?.text) {
    return {
      text: content.extendedTextMessage.text,
      mediaType: null,
      isAudio: false,
      attachmentMeta: null,
    };
  }
  if (content.audioMessage) {
    return { text: "[Áudio recebido]", mediaType: "audio", isAudio: true, attachmentMeta: null };
  }
  if (content.imageMessage) {
    const mime = content.imageMessage.mimetype ?? "image/jpeg";
    const ext = mime.includes("png") ? ".png" : mime.includes("webp") ? ".webp" : ".jpg";
    return {
      text: content.imageMessage.caption ?? "[Imagem recebida]",
      mediaType: "image",
      isAudio: false,
      attachmentMeta: { filename: `whatsapp-imagem-${Date.now()}${ext}`, mimeType: mime },
    };
  }
  if (content.documentMessage) {
    const mime = content.documentMessage.mimetype ?? "application/pdf";
    const fname = content.documentMessage.fileName || `whatsapp-documento-${Date.now()}.pdf`;
    return {
      text: content.documentMessage.caption ?? "[Documento recebido]",
      mediaType: "document",
      isAudio: false,
      attachmentMeta: { filename: fname, mimeType: mime },
    };
  }
  return { text: "", mediaType: "unknown", isAudio: false, attachmentMeta: null };
}

function extractMessageTimestampMs(msg: WAMessage): number | null {
  const raw = msg.messageTimestamp;
  if (raw === null || raw === undefined) return null;
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(num) || num <= 0) return null;
  return num > 1e12 ? num : num * 1000;
}

export class BaileysAdapter implements ChannelAdapter {
  readonly channel = "whatsapp" as const;
  private state: ChannelState;
  private socket: BaileysSocketLike | null = null;
  private closeAuthFn: (() => void) | null = null;
  private running = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectAttempts = 0;
  private readonly sentMessageIds = new Set<string>();
  private messageHandlers: Array<(msg: NormalizedInboundMessage) => Promise<void> | void> = [];
  private statusHandlers: Array<(state: ChannelState) => void> = [];
  private qrHandlers: Array<(dataUrl: string | null) => void> = [];
  private mobileApprovalHandler?: MobileApprovalHandler;

  private readonly debouncer: MessageDebouncer;
  private readonly socketFactory: BaileysSocketFactory;
  private readonly qrGenerator: (text: string) => Promise<string>;
  private readonly mediaDownloader: (msg: WAMessage) => Promise<Buffer | null>;
  private readonly nowFn: () => number;

  constructor(
    private readonly authDbPath: string,
    private readonly settingsService: SettingsService,
    private readonly clientService: ClientService,
    private readonly conversationService: ConversationService,
    private readonly audioTranscriber: AudioTranscriber,
    options?: {
      socketFactory?: BaileysSocketFactory;
      qrGenerator?: (text: string) => Promise<string>;
      mediaDownloader?: (msg: WAMessage) => Promise<Buffer | null>;
      nowFn?: () => number;
    },
  ) {
    this.socketFactory = options?.socketFactory ?? defaultSocketFactory;
    this.qrGenerator = options?.qrGenerator ?? ((qr) => qrcode.toDataURL(qr));
    this.nowFn = options?.nowFn ?? (() => Date.now());
    this.mediaDownloader =
      options?.mediaDownloader ??
      (async (msg) => {
        try {
          const buf = await downloadMediaMessage(msg, "buffer", {});
          return Buffer.isBuffer(buf) ? buf : null;
        } catch {
          return null;
        }
      });

    this.debouncer = new MessageDebouncer(
      () => this.settingsService.getSettings().whatsapp.debounceMs,
      async (merged) => {
        const inbound: NormalizedInboundMessage = {
          channel: "whatsapp",
          externalConversationId: merged.externalConversationId,
          externalMessageId: merged.externalMessageId,
          contactName: merged.contactName,
          contactAddress: merged.contactAddress,
          clientId: merged.clientId,
          text: merged.combinedText,
          mediaType: merged.mediaType,
          attachments: merged.attachments.length > 0 ? merged.attachments : undefined,
          forceEscalateToHuman: merged.forceEscalateToHuman,
          timestamp: merged.timestamp,
        };
        for (const handler of this.messageHandlers) {
          await handler(inbound);
        }
      },
    );

    this.state = {
      channel: "whatsapp",
      status: "stopped",
      lastError: null,
      qrDataUrl: null,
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

  onQr(handler: (dataUrl: string | null) => void): void {
    this.qrHandlers.push(handler);
  }

  setMobileApprovalHandler(handler: MobileApprovalHandler): void {
    this.mobileApprovalHandler = handler;
  }

  private setStatus(
    status: ChannelState["status"],
    lastError: string | null = null,
    qrDataUrl?: string | null,
  ): void {
    const now = new Date().toISOString();
    this.state = {
      channel: "whatsapp",
      status,
      lastError,
      qrDataUrl: qrDataUrl !== undefined ? qrDataUrl : this.state.qrDataUrl,
      connectedAt: status === "connected" ? now : this.state.connectedAt,
      updatedAt: now,
    };
    for (const handler of this.statusHandlers) {
      handler(this.getState());
    }
  }

  private emitQr(dataUrl: string | null): void {
    for (const handler of this.qrHandlers) {
      handler(dataUrl);
    }
  }

  private closeCurrentAuth(): void {
    if (this.closeAuthFn) {
      try {
        this.closeAuthFn();
      } catch {
        // ignore close error
      }
      this.closeAuthFn = null;
    }
  }

  async start(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.reconnectAttempts = 0;
    await this.connectSocket();
  }

  async stop(): Promise<void> {
    this.running = false;
    this.debouncer.cancelAll();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.socket) {
      try {
        this.socket.end?.();
      } catch {
        // ignore close errors
      }
      this.socket = null;
    }
    this.closeCurrentAuth();
    this.emitQr(null);
    this.setStatus("stopped", null, null);
  }

  async logout(): Promise<void> {
    this.running = false;
    this.debouncer.cancelAll();
    if (this.socket) {
      try {
        await this.socket.logout?.();
      } catch {
        // ignore logout error
      }
      this.socket = null;
    }
    this.closeCurrentAuth();
    this.emitQr(null);
    this.setStatus("stopped", null, null);
  }

  private async connectSocket(): Promise<void> {
    this.closeCurrentAuth();
    this.setStatus(this.reconnectAttempts > 0 ? "reconnecting" : "starting");
    try {
      const { socket, saveCreds, closeAuth } = await this.socketFactory({
        authDbPath: this.authDbPath,
      });
      this.socket = socket;
      this.closeAuthFn = closeAuth ?? null;

      socket.ev.on("creds.update", () => {
        void saveCreds();
      });

      socket.ev.on("connection.update", (update: unknown) => {
        void this.handleConnectionUpdate(
          update as {
            connection?: string;
            qr?: string;
            lastDisconnect?: { error?: unknown };
          },
        );
      });

      socket.ev.on("messages.upsert", (payload: unknown) => {
        const p = payload as { messages?: WAMessage[]; type?: string };
        if (p.type && p.type !== "notify") return;
        for (const msg of p.messages ?? []) {
          void this.handleIncomingMessage(msg);
        }
      });
    } catch (error) {
      this.scheduleReconnect(error instanceof Error ? error.message : String(error));
    }
  }

  private async handleConnectionUpdate(update: {
    connection?: string;
    qr?: string;
    lastDisconnect?: { error?: unknown };
  }): Promise<void> {
    if (update.qr) {
      const dataUrl = await this.qrGenerator(update.qr);
      this.emitQr(dataUrl);
      this.setStatus("qr_required", null, dataUrl);
      return;
    }

    if (update.connection === "open") {
      this.reconnectAttempts = 0;
      this.emitQr(null);
      this.setStatus("connected", null, null);
      return;
    }

    if (update.connection === "close") {
      const statusCode =
        update.lastDisconnect?.error instanceof Boom
          ? update.lastDisconnect.error.output.statusCode
          : undefined;

      if (statusCode === DisconnectReason.loggedOut) {
        this.running = false;
        this.closeCurrentAuth();
        this.emitQr(null);
        this.setStatus("qr_required", "Session logged out. Scan QR again.", null);
        return;
      }

      if (this.running) {
        this.scheduleReconnect(`Connection closed (${statusCode ?? "unknown"})`);
      }
    }
  }

  private scheduleReconnect(reason: string): void {
    if (!this.running || this.reconnectTimer) return;
    this.reconnectAttempts += 1;
    const delayMs = Math.min(180_000, 2000 * 2 ** Math.min(this.reconnectAttempts - 1, 6));
    this.setStatus("reconnecting", reason);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connectSocket();
    }, delayMs);
  }

  async handleIncomingMessage(msg: WAMessage): Promise<void> {
    const key = msg.key as {
      remoteJid?: string | null;
      remoteJidAlt?: string | null;
      fromMe?: boolean | null;
      id?: string | null;
    };
    const msgId = key.id;
    if (!msgId || !key.remoteJid) return;

    const settings = this.settingsService.getSettings().whatsapp;
    if (
      shouldIgnoreJid(key.remoteJid, {
        ignoreGroups: settings.ignoreGroups,
        ignoreBroadcasts: settings.ignoreBroadcasts,
        ignoreNewsletters: settings.ignoreNewsletters,
      })
    ) {
      return;
    }

    const resolved = resolveContactIdentifier(key);
    if (!resolved) return;

    const extracted = extractTextFromWaMessage(msg);

    // Handle owner self-chat approval commands & manual human handoff (fromMe)
    if (key.fromMe) {
      if (this.sentMessageIds.has(msgId)) {
        return;
      }

      const ownerDigits = settings.ownerPhone.replace(/\D+/g, "");
      const isSelfChat =
        Boolean(ownerDigits && resolved.phoneNumber === ownerDigits) ||
        Boolean(
          this.socket?.user?.id &&
          resolved.jid.startsWith(this.socket.user.id.split(":")[0] ?? "__none__"),
        );

      if (
        settings.mobileApprovalEnabled &&
        isSelfChat &&
        this.mobileApprovalHandler &&
        extracted.text
      ) {
        const cmd = parseMobileApprovalCommand(extracted.text);
        if (cmd) {
          const replyText = await this.mobileApprovalHandler(cmd);
          if (replyText) {
            await this.sendMessage({ recipient: resolved.jid, body: replyText });
          }
          return;
        }
      }

      const conv = this.conversationService.findByExternal("whatsapp", resolved.normalizedId);
      if (conv) {
        this.conversationService.pauseForHuman(conv.id, settings.handoffPauseMinutes);
      } else {
        const created = this.conversationService.upsertConversation({
          channel: "whatsapp",
          externalId: resolved.normalizedId,
          contactName: msg.pushName ?? resolved.normalizedId,
          contactAddress: resolved.jid,
        });
        this.conversationService.pauseForHuman(created.id, settings.handoffPauseMinutes);
      }
      return;
    }

    if (this.conversationService.hasProcessed("whatsapp", msgId)) {
      return;
    }

    const client = resolved.phoneNumber
      ? this.clientService.findByWhatsapp(resolved.phoneNumber)
      : null;

    if (
      !isContactAllowed(
        resolved.phoneNumber ?? resolved.jid,
        settings.contactFilterMode,
        settings.blocklist,
        client !== null,
      )
    ) {
      this.conversationService.markProcessed("whatsapp", msgId);
      return;
    }

    let text = extracted.text;
    let forceEscalateToHuman = false;

    const msgTsMs = extractMessageTimestampMs(msg);
    if (msgTsMs !== null && this.nowFn() - msgTsMs > STALE_MESSAGE_THRESHOLD_MS) {
      // Stale message arriving after long offline gap -> never auto-reply blindly
      forceEscalateToHuman = true;
    }

    let downloadedAttachments:
      Array<{ filename: string; mimeType: string; data: Buffer }> | undefined;
    if (extracted.isAudio) {
      const audioBuf = await this.mediaDownloader(msg);
      const transcription = await this.audioTranscriber.transcribeIfEnabled(audioBuf);
      if (transcription.transcribed && transcription.text) {
        text = transcription.text;
      } else {
        text = "[Áudio recebido — encaminhado para revisão humana]";
        forceEscalateToHuman = true;
      }
    } else if (extracted.mediaType && extracted.mediaType !== "unknown") {
      if (extracted.attachmentMeta) {
        const mediaBuf = await this.mediaDownloader(msg);
        if (mediaBuf && mediaBuf.byteLength > 0 && mediaBuf.byteLength <= 10 * 1024 * 1024) {
          downloadedAttachments = [
            {
              filename: extracted.attachmentMeta.filename,
              mimeType: extracted.attachmentMeta.mimeType,
              data: mediaBuf,
            },
          ];
        }
      }
      if (!text.trim()) forceEscalateToHuman = true;
    }

    if (!text.trim()) return;

    this.debouncer.enqueue(resolved.normalizedId, {
      messageId: msgId,
      text,
      contactName: client?.name ?? msg.pushName ?? resolved.normalizedId,
      contactAddress: resolved.jid,
      clientId: client?.id ?? null,
      mediaType: extracted.mediaType,
      attachments: downloadedAttachments,
      forceEscalateToHuman,
      timestamp: new Date(msgTsMs ?? this.nowFn()),
    });
  }

  async sendMessage(
    payload: OutboundMessage,
    options?: { sendComposing?: boolean },
  ): Promise<SendMessageResult> {
    if (!this.socket) {
      throw new Error("WhatsApp socket is not connected");
    }
    const jid = toWhatsappJid(payload.recipient);
    if (options?.sendComposing && this.socket.sendPresenceUpdate) {
      try {
        await this.socket.sendPresenceUpdate("composing", jid);
      } catch {
        // non-fatal presence failure
      }
    }
    const result = payload.attachment
      ? await this.socket.sendMessage(jid, {
          document: payload.attachment.data,
          mimetype: payload.attachment.mimeType,
          fileName: payload.attachment.filename,
          caption: payload.body,
        })
      : await this.socket.sendMessage(jid, { text: payload.body });
    const sentId = result?.key?.id;
    if (sentId) {
      this.sentMessageIds.add(sentId);
      if (this.sentMessageIds.size > 500) {
        const first = this.sentMessageIds.values().next().value;
        if (first) this.sentMessageIds.delete(first);
      }
    }
    return { externalId: sentId ?? undefined };
  }

  async flushPendingDebounce(conversationKey: string): Promise<void> {
    await this.debouncer.flush(conversationKey);
  }
}
