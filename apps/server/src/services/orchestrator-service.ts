import crypto from "node:crypto";
import { nanoid } from "nanoid";
import type {
  ChannelType,
  Message,
  PendingDraft,
  PendingDraftStatus,
  WsEvent,
} from "@newrome/shared";
import { isWithinBusinessHours } from "../ai/business-hours.js";
import type { AIEngine } from "../ai/ai-engine.js";
import type { DatabaseDriver } from "../db/driver.js";
import type { ConversationService } from "./conversation-service.js";
import type { SettingsService } from "./settings-service.js";

export interface NormalizedInboundMessage {
  channel: ChannelType;
  externalConversationId: string;
  externalMessageId: string;
  contactName: string;
  contactAddress: string;
  clientId?: string | null;
  subject?: string | null;
  inReplyTo?: string | null;
  referencesHeader?: string | null;
  text: string;
  mediaType?: string | null;
  forceEscalateToHuman?: boolean;
  timestamp?: Date;
}

export interface OrchestratorDispatchFn {
  (payload: {
    channel: ChannelType;
    recipient: string;
    subject?: string | null;
    body: string;
    conversationId: string;
    inReplyTo?: string | null;
    referencesHeader?: string | null;
    isAutomated?: boolean;
  }): Promise<string | void>;
}

export interface OrchestratorOutcome {
  status:
    | "duplicate"
    | "human_paused"
    | "panic_paused"
    | "outside_hours_ignored"
    | "outside_hours_replied"
    | "simulated"
    | "draft_created"
    | "replied"
    | "ignored"
    | "escalated";
  conversationId?: string;
  messageId?: string;
  draft?: PendingDraft;
  replySent?: string;
}

interface DraftRow {
  id: string;
  conversation_id: string;
  channel: ChannelType;
  incoming_message_id: string | null;
  incoming_text?: string | null;
  contact_name?: string | null;
  contact_address?: string | null;
  subject: string | null;
  in_reply_to: string | null;
  references_header: string | null;
  suggested_reply: string;
  edited_reply: string | null;
  confidence: number;
  action: PendingDraft["action"];
  reason: string;
  matched_guideline_ids_json: string;
  status: PendingDraftStatus;
  approval_code: string;
  prepared_by_name?: string | null;
  reviewed_by_name?: string | null;
  created_at: string;
  resolved_at: string | null;
}

function mapDraft(row: DraftRow): PendingDraft {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    channel: row.channel,
    incomingMessageId: row.incoming_message_id,
    incomingText: row.incoming_text ?? null,
    contactName: row.contact_name ?? null,
    contactAddress: row.contact_address ?? null,
    subject: row.subject ?? null,
    inReplyTo: row.in_reply_to ?? null,
    referencesHeader: row.references_header ?? null,
    suggestedReply: row.suggested_reply,
    editedReply: row.edited_reply,
    confidence: row.confidence,
    action: row.action,
    reason: row.reason,
    matchedGuidelineIds: JSON.parse(row.matched_guideline_ids_json) as string[],
    status: row.status,
    approvalCode: row.approval_code,
    preparedByName: row.prepared_by_name ?? null,
    reviewedByName: row.reviewed_by_name ?? null,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

function generateApprovalCode(): string {
  return crypto.randomBytes(2).toString("hex").toUpperCase();
}

function formatReplySubject(subject?: string | null): string | null {
  if (!subject || !subject.trim()) return null;
  const clean = subject.trim();
  return /^re:/i.test(clean) ? clean : `Re: ${clean}`;
}

export class OrchestratorService {
  private sender: OrchestratorDispatchFn = async () => {
    // No-op until channel dispatcher is attached
  };
  private onDraftCreatedHook?: (draft: PendingDraft) => void;

  constructor(
    private readonly db: DatabaseDriver,
    private readonly settingsService: SettingsService,
    private readonly conversationService: ConversationService,
    private readonly aiEngine: AIEngine,
    private readonly emitEvent: (event: WsEvent) => void,
  ) {}

  setSender(fn: OrchestratorDispatchFn): void {
    this.sender = fn;
  }

  onDraftCreated(fn: (draft: PendingDraft) => void): void {
    this.onDraftCreatedHook = fn;
  }

  togglePanic(paused: boolean): { paused: boolean; cancelledQueued: number } {
    this.settingsService.setPanicPaused(paused);
    let cancelledQueued = 0;
    if (paused) {
      const queuedIds = this.db
        .all<{ id: string }>("SELECT id FROM outbound_queue WHERE status = 'queued'")
        .map((r) => r.id);
      cancelledQueued = this.db.run(
        "UPDATE outbound_queue SET status = 'cancelled', last_error = 'Panic pause activated' WHERE status = 'queued'",
      ).changes;
      for (const qId of queuedIds) {
        const updatedMsg = this.conversationService.updateMessageDeliveryStatus(qId, "cancelled");
        if (updatedMsg) {
          this.emitEvent({
            type: "message:updated",
            payload: updatedMsg,
            timestamp: new Date().toISOString(),
          });
        }
      }
    }
    this.emitEvent({
      type: "panic:changed",
      payload: { paused },
      timestamp: new Date().toISOString(),
    });
    return { paused, cancelledQueued };
  }

  private async dispatchAndRecordOutbound(input: {
    channel: ChannelType;
    recipient: string;
    subject?: string | null;
    body: string;
    conversationId: string;
    senderLabel: string;
    inReplyTo?: string | null;
    referencesHeader?: string | null;
    isAutomated?: boolean;
    actorName?: string | null;
  }): Promise<Message> {
    const queueItemId = await this.sender({
      channel: input.channel,
      recipient: input.recipient,
      subject: input.subject ?? null,
      body: input.body,
      conversationId: input.conversationId,
      inReplyTo: input.inReplyTo ?? null,
      referencesHeader: input.referencesHeader ?? null,
      isAutomated: input.isAutomated ?? true,
    });

    const saved = this.conversationService.addMessage({
      conversationId: input.conversationId,
      channel: input.channel,
      direction: "outbound",
      sender: input.senderLabel,
      body: input.body,
      deliveryStatus: typeof queueItemId === "string" ? "queued" : "sent",
      queueItemId: typeof queueItemId === "string" ? queueItemId : null,
      actorName: input.actorName ?? null,
    });

    this.emitEvent({
      type: "message:received",
      payload: saved,
      timestamp: new Date().toISOString(),
    });

    return saved;
  }

  async sendManualReply(
    conversationId: string,
    body: string,
    actorName?: string | null,
  ): Promise<Message> {
    const settings = this.settingsService.getSettings();
    if (settings.operation.panicPaused) {
      throw new Error("Cannot send while panic pause is active");
    }
    const conv = this.conversationService.getById(conversationId);
    if (!conv) {
      throw new Error("Conversation not found");
    }

    const latestInboundExt = this.conversationService.getLatestInboundExternalId(conv.id);
    const saved = await this.dispatchAndRecordOutbound({
      channel: conv.channel,
      recipient: conv.contactAddress,
      subject:
        conv.channel === "email" ? (formatReplySubject(conv.lastSubject) ?? "NewRome") : null,
      body: body.trim(),
      conversationId: conv.id,
      senderLabel: "human-manual",
      inReplyTo: conv.channel === "email" ? latestInboundExt : null,
      referencesHeader: conv.channel === "email" ? latestInboundExt : null,
      isAutomated: false,
      actorName: actorName ?? null,
    });

    this.conversationService.pauseForHuman(conv.id, settings.whatsapp.handoffPauseMinutes);
    return saved;
  }

  async handleInboundMessage(msg: NormalizedInboundMessage): Promise<OrchestratorOutcome> {
    if (this.conversationService.hasProcessed(msg.channel, msg.externalMessageId)) {
      return { status: "duplicate" };
    }
    this.conversationService.markProcessed(msg.channel, msg.externalMessageId);

    const now = msg.timestamp ?? new Date();
    const replySubject = formatReplySubject(msg.subject);
    const inReplyTo = msg.inReplyTo ?? msg.externalMessageId;
    const referencesHeader = msg.referencesHeader ?? null;

    const conv = this.conversationService.upsertConversation({
      channel: msg.channel,
      externalId: msg.externalConversationId,
      clientId: msg.clientId ?? null,
      contactName: msg.contactName,
      contactAddress: msg.contactAddress,
      lastSubject: msg.subject ?? null,
      timestamp: now.toISOString(),
    });

    const savedMsg: Message = this.conversationService.addMessage({
      conversationId: conv.id,
      channel: msg.channel,
      direction: "inbound",
      sender: msg.contactAddress,
      body: msg.text,
      mediaType: msg.mediaType ?? null,
      externalMessageId: msg.externalMessageId,
      isSimulation: false,
      deliveryStatus: "sent",
      createdAt: now.toISOString(),
    });

    this.emitEvent({
      type: "message:received",
      payload: savedMsg,
      timestamp: new Date().toISOString(),
    });

    if (this.conversationService.isHumanPaused(conv.id, now)) {
      return { status: "human_paused", conversationId: conv.id, messageId: savedMsg.id };
    }

    const settings = this.settingsService.getSettings();
    if (settings.operation.panicPaused) {
      return { status: "panic_paused", conversationId: conv.id, messageId: savedMsg.id };
    }

    if (msg.forceEscalateToHuman) {
      const draft = this.createDraft({
        conversationId: conv.id,
        channel: msg.channel,
        incomingMessageId: savedMsg.id,
        subject: replySubject,
        inReplyTo,
        referencesHeader,
        suggestedReply: "Recebi sua mensagem. Em instantes um atendente humano irá responder.",
        confidence: 0,
        action: "escalate",
        reason: "Media/audio or delayed reconnection message requires human review",
        matchedGuidelineIds: [],
      });
      return { status: "draft_created", conversationId: conv.id, messageId: savedMsg.id, draft };
    }

    if (!isWithinBusinessHours(settings.operation.businessHours, now)) {
      const behavior = settings.operation.businessHours.outsideBehavior;
      if (behavior === "ignore") {
        return {
          status: "outside_hours_ignored",
          conversationId: conv.id,
          messageId: savedMsg.id,
        };
      }
      if (behavior === "auto_reply_message" && settings.operation.mode !== "simulation") {
        const text = settings.operation.businessHours.outsideMessage.trim();
        if (text) {
          await this.dispatchAndRecordOutbound({
            channel: msg.channel,
            recipient: msg.contactAddress,
            subject: replySubject,
            body: text,
            conversationId: conv.id,
            senderLabel: "bot",
            inReplyTo,
            referencesHeader,
          });
          return {
            status: "outside_hours_replied",
            conversationId: conv.id,
            messageId: savedMsg.id,
            replySent: text,
          };
        }
      }
    }

    const history = this.conversationService
      .getRecentHistoryForAI(conv.id, 10)
      .filter((_, idx, arr) => idx < arr.length - 1);

    const evalRes = await this.aiEngine.evaluate({
      channel: msg.channel,
      conversationId: conv.id,
      incomingMessage: msg.text,
      history,
    });

    if (evalRes.auditLog) {
      this.emitEvent({
        type: "audit:logged",
        payload: evalRes.auditLog,
        timestamp: new Date().toISOString(),
      });
    }

    // P0.4: Re-read panic & human handoff state AFTER async AI generation to close the race window
    const latestSettings = this.settingsService.getSettings();
    const postAiNow = new Date();
    if (latestSettings.operation.panicPaused) {
      return { status: "panic_paused", conversationId: conv.id, messageId: savedMsg.id };
    }
    if (this.conversationService.isHumanPaused(conv.id, postAiNow)) {
      return { status: "human_paused", conversationId: conv.id, messageId: savedMsg.id };
    }

    const { decision } = evalRes;
    const mode = latestSettings.operation.mode;

    const applyBotDisclosure = (rawReply: string): string => {
      if (!latestSettings.operation.botDisclosureEnabled) return rawReply;
      const prefix = (
        latestSettings.operation.botDisclosureText ?? "🤖 Assistente virtual do escritório:"
      ).trim();
      if (!prefix || rawReply.startsWith(prefix)) return rawReply;
      return `${prefix}\n${rawReply}`;
    };

    const areMatchedGuidelinesAutoAllowed = (matchedIds: readonly string[]): boolean => {
      const uniqueIds = Array.from(new Set(matchedIds.map((id) => id.trim()).filter(Boolean)));
      // Fail-closed: autonomous replies MUST cite at least one existing, enabled, auto-allowed guideline
      if (uniqueIds.length === 0) return false;
      const placeholders = uniqueIds.map(() => "?").join(", ");
      const allowedRow = this.db.get<{ cnt: number }>(
        `SELECT count(*) as cnt FROM guidelines
         WHERE id IN (${placeholders}) AND enabled = 1 AND allow_auto_reply = 1`,
        ...uniqueIds,
      );
      return (allowedRow?.cnt ?? 0) === uniqueIds.length;
    };

    if (mode === "simulation") {
      if (decision.replyText) {
        this.conversationService.addMessage({
          conversationId: conv.id,
          channel: msg.channel,
          direction: "outbound",
          sender: "bot-simulation",
          body: decision.replyText,
          isSimulation: true,
          deliveryStatus: "sent",
        });
      }
      return { status: "simulated", conversationId: conv.id, messageId: savedMsg.id };
    }

    if (decision.action === "ignore") {
      return { status: "ignored", conversationId: conv.id, messageId: savedMsg.id };
    }

    if (decision.action === "escalate" || !decision.replyText) {
      return { status: "escalated", conversationId: conv.id, messageId: savedMsg.id };
    }

    const withinHours = isWithinBusinessHours(settings.operation.businessHours, now);
    const forceCopilotForOutsideHours =
      !withinHours && settings.operation.businessHours.outsideBehavior === "copilot";

    if (mode === "copilot" || forceCopilotForOutsideHours) {
      const draft = this.createDraft({
        conversationId: conv.id,
        channel: msg.channel,
        incomingMessageId: savedMsg.id,
        subject: replySubject,
        inReplyTo,
        referencesHeader,
        suggestedReply: decision.replyText,
        confidence: decision.confidence,
        action: decision.action,
        reason: decision.reason,
        matchedGuidelineIds: decision.matchedGuidelineIds,
      });
      return { status: "draft_created", conversationId: conv.id, messageId: savedMsg.id, draft };
    }

    if (mode === "autonomous") {
      const autoAllowed = areMatchedGuidelinesAutoAllowed(decision.matchedGuidelineIds);
      if (
        decision.action === "reply" &&
        decision.confidence >= latestSettings.operation.autoReplyMinConfidence &&
        !evalRes.guardrailBlocked &&
        autoAllowed
      ) {
        const finalBody = applyBotDisclosure(decision.replyText);
        await this.dispatchAndRecordOutbound({
          channel: msg.channel,
          recipient: msg.contactAddress,
          subject: replySubject,
          body: finalBody,
          conversationId: conv.id,
          senderLabel: "bot",
          inReplyTo,
          referencesHeader,
        });
        return {
          status: "replied",
          conversationId: conv.id,
          messageId: savedMsg.id,
          replySent: finalBody,
        };
      }
      if (!autoAllowed && decision.action === "reply") {
        const draft = this.createDraft({
          conversationId: conv.id,
          channel: msg.channel,
          incomingMessageId: savedMsg.id,
          subject: replySubject,
          inReplyTo,
          referencesHeader,
          suggestedReply: decision.replyText,
          confidence: decision.confidence,
          action: decision.action,
          reason: `${decision.reason} [Orientação restrita ao Copiloto]`,
          matchedGuidelineIds: decision.matchedGuidelineIds,
        });
        return { status: "draft_created", conversationId: conv.id, messageId: savedMsg.id, draft };
      }
      return { status: "escalated", conversationId: conv.id, messageId: savedMsg.id };
    }

    // Hybrid mode
    const autoAllowedHybrid = areMatchedGuidelinesAutoAllowed(decision.matchedGuidelineIds);
    if (
      decision.action === "reply" &&
      decision.confidence >= latestSettings.operation.autoReplyMinConfidence &&
      !evalRes.guardrailBlocked &&
      autoAllowedHybrid
    ) {
      const finalBody = applyBotDisclosure(decision.replyText);
      await this.dispatchAndRecordOutbound({
        channel: msg.channel,
        recipient: msg.contactAddress,
        subject: replySubject,
        body: finalBody,
        conversationId: conv.id,
        senderLabel: "bot",
        inReplyTo,
        referencesHeader,
      });
      return {
        status: "replied",
        conversationId: conv.id,
        messageId: savedMsg.id,
        replySent: finalBody,
      };
    }

    if (decision.confidence >= latestSettings.operation.copilotMinConfidence) {
      const draft = this.createDraft({
        conversationId: conv.id,
        channel: msg.channel,
        incomingMessageId: savedMsg.id,
        subject: replySubject,
        inReplyTo,
        referencesHeader,
        suggestedReply: decision.replyText,
        confidence: decision.confidence,
        action: decision.action,
        reason: autoAllowedHybrid
          ? decision.reason
          : `${decision.reason} [Orientação restrita ao Copiloto]`,
        matchedGuidelineIds: decision.matchedGuidelineIds,
      });
      return { status: "draft_created", conversationId: conv.id, messageId: savedMsg.id, draft };
    }

    return { status: "escalated", conversationId: conv.id, messageId: savedMsg.id };
  }

  private createDraft(input: {
    conversationId: string;
    channel: ChannelType;
    incomingMessageId: string | null;
    subject: string | null;
    inReplyTo: string | null;
    referencesHeader: string | null;
    suggestedReply: string;
    confidence: number;
    action: PendingDraft["action"];
    reason: string;
    matchedGuidelineIds: string[];
  }): PendingDraft {
    const id = nanoid();
    const approvalCode = generateApprovalCode();
    const createdAt = new Date().toISOString();

    this.db.run(
      `INSERT INTO pending_drafts
       (id, conversation_id, channel, incoming_message_id, subject, in_reply_to, references_header,
        suggested_reply, edited_reply, confidence, action, reason, matched_guideline_ids_json,
        status, approval_code, created_at, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 'pending', ?, ?, NULL)`,
      id,
      input.conversationId,
      input.channel,
      input.incomingMessageId,
      input.subject,
      input.inReplyTo,
      input.referencesHeader,
      input.suggestedReply,
      input.confidence,
      input.action,
      input.reason,
      JSON.stringify(input.matchedGuidelineIds),
      approvalCode,
      createdAt,
    );

    const draft = this.getDraftById(id);
    if (!draft) {
      throw new Error("Failed to read created draft");
    }
    this.emitEvent({
      type: "draft:created",
      payload: draft,
      timestamp: new Date().toISOString(),
    });
    this.onDraftCreatedHook?.(draft);
    return draft;
  }

  createProactiveDraft(input: {
    conversationId: string;
    channel: ChannelType;
    subject: string | null;
    suggestedReply: string;
    reason: string;
    confidence?: number;
  }): PendingDraft {
    return this.createDraft({
      conversationId: input.conversationId,
      channel: input.channel,
      incomingMessageId: null,
      subject: input.subject,
      inReplyTo: null,
      referencesHeader: null,
      suggestedReply: input.suggestedReply,
      confidence: input.confidence ?? 0.9,
      action: "draft",
      reason: input.reason,
      matchedGuidelineIds: [],
    });
  }

  listDrafts(status?: PendingDraftStatus): PendingDraft[] {
    const where = status ? "WHERE d.status = ?" : "";
    const params = status ? [status] : [];
    return this.db
      .all<DraftRow>(
        `SELECT d.*, m.body as incoming_text, c.contact_name, c.contact_address
         FROM pending_drafts d
         LEFT JOIN messages m ON m.id = d.incoming_message_id
         LEFT JOIN conversations c ON c.id = d.conversation_id
         ${where}
         ORDER BY d.created_at DESC`,
        ...params,
      )
      .map(mapDraft);
  }

  getDraftById(id: string): PendingDraft | null {
    const row = this.db.get<DraftRow>(
      `SELECT d.*, m.body as incoming_text, c.contact_name, c.contact_address
       FROM pending_drafts d
       LEFT JOIN messages m ON m.id = d.incoming_message_id
       LEFT JOIN conversations c ON c.id = d.conversation_id
       WHERE d.id = ?`,
      id,
    );
    return row ? mapDraft(row) : null;
  }

  getPendingDraftByCode(code: string): PendingDraft | null {
    const row = this.db.get<DraftRow>(
      `SELECT d.*, m.body as incoming_text, c.contact_name, c.contact_address
       FROM pending_drafts d
       LEFT JOIN messages m ON m.id = d.incoming_message_id
       LEFT JOIN conversations c ON c.id = d.conversation_id
       WHERE upper(d.approval_code) = ? AND d.status = 'pending'
       ORDER BY d.created_at DESC
       LIMIT 1`,
      code.trim().toUpperCase(),
    );
    return row ? mapDraft(row) : null;
  }

  editPendingDraft(
    id: string,
    editedReply: string,
    preparedByName?: string | null,
  ): PendingDraft | null {
    const draft = this.getDraftById(id);
    if (!draft || draft.status !== "pending") {
      return null;
    }
    this.db.run(
      `UPDATE pending_drafts SET edited_reply = ?, prepared_by_name = COALESCE(?, prepared_by_name) WHERE id = ?`,
      editedReply.trim(),
      preparedByName ?? null,
      id,
    );
    const updated = this.getDraftById(id);
    if (updated) {
      this.emitEvent({
        type: "draft:updated",
        payload: updated,
        timestamp: new Date().toISOString(),
      });
    }
    return updated;
  }

  async approveDraft(
    id: string,
    editedReply?: string,
    reviewedByName?: string | null,
  ): Promise<PendingDraft | null> {
    const draft = this.getDraftById(id);
    if (!draft || draft.status !== "pending") {
      return null;
    }
    const settings = this.settingsService.getSettings();
    if (settings.operation.panicPaused) {
      throw new Error("Cannot send while panic pause is active");
    }

    const conv = this.conversationService.getById(draft.conversationId);
    if (!conv) {
      throw new Error("Conversation not found for draft");
    }

    const finalText = editedReply?.trim() || draft.editedReply?.trim() || draft.suggestedReply;
    await this.dispatchAndRecordOutbound({
      channel: draft.channel,
      recipient: conv.contactAddress,
      subject: draft.subject ?? null,
      body: finalText,
      conversationId: conv.id,
      senderLabel: "human-approved",
      inReplyTo: draft.inReplyTo ?? null,
      referencesHeader: draft.referencesHeader ?? null,
      isAutomated: false,
      actorName: reviewedByName ?? null,
    });

    const resolvedAt = new Date().toISOString();
    this.db.run(
      `UPDATE pending_drafts SET status = 'approved', edited_reply = ?, reviewed_by_name = ?, resolved_at = ? WHERE id = ?`,
      editedReply?.trim() ?? draft.editedReply ?? null,
      reviewedByName ?? null,
      resolvedAt,
      id,
    );

    const updated = this.getDraftById(id);
    if (updated) {
      this.emitEvent({ type: "draft:updated", payload: updated, timestamp: resolvedAt });
    }
    return updated;
  }

  rejectDraft(id: string, reviewedByName?: string | null): PendingDraft | null {
    const draft = this.getDraftById(id);
    if (!draft || draft.status !== "pending") {
      return null;
    }
    const resolvedAt = new Date().toISOString();
    this.db.run(
      "UPDATE pending_drafts SET status = 'rejected', reviewed_by_name = ?, resolved_at = ? WHERE id = ?",
      reviewedByName ?? null,
      resolvedAt,
      id,
    );
    const updated = this.getDraftById(id);
    if (updated) {
      this.emitEvent({ type: "draft:updated", payload: updated, timestamp: resolvedAt });
    }
    return updated;
  }
}
