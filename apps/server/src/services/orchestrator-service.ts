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
import { DraftRepository } from "./draft-repository.js";
import type { SettingsService } from "./settings-service.js";

export interface InboundAttachment {
  filename: string;
  mimeType: string;
  data: Buffer;
}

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
  attachments?: InboundAttachment[];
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
    attachmentFileId?: string | null;
    isAutomated?: boolean;
  }): Promise<string | void>;
}

export type InboundIntakeHook = (input: {
  conversationId: string;
  channel: ChannelType;
  contactName: string;
  contactAddress: string;
  clientId?: string | null;
  text: string;
  attachments?: InboundAttachment[];
}) => { promptAddon: string | null };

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

function formatReplySubject(subject?: string | null): string | null {
  if (!subject || !subject.trim()) return null;
  const clean = subject.trim();
  return /^re:/i.test(clean) ? clean : `Re: ${clean}`;
}

export class OrchestratorService {
  private readonly drafts: DraftRepository;
  private sender: OrchestratorDispatchFn = async () => {
    // No-op until channel dispatcher is attached
  };
  private onDraftCreatedHook?: (draft: PendingDraft) => void;
  private inboundIntakeHook?: InboundIntakeHook;

  constructor(
    private readonly db: DatabaseDriver,
    private readonly settingsService: SettingsService,
    private readonly conversationService: ConversationService,
    private readonly aiEngine: AIEngine,
    private readonly emitEvent: (event: WsEvent) => void,
  ) {
    this.drafts = new DraftRepository(db);
  }

  setSender(fn: OrchestratorDispatchFn): void {
    this.sender = fn;
  }

  onDraftCreated(fn: (draft: PendingDraft) => void): void {
    this.onDraftCreatedHook = fn;
  }

  setInboundIntakeHook(fn: InboundIntakeHook): void {
    this.inboundIntakeHook = fn;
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
    attachmentFileId?: string | null;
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
      attachmentFileId: input.attachmentFileId ?? null,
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

    // Save inbound attachments into client/lead folder and update intake triage stage
    const intakeResult = this.inboundIntakeHook?.({
      conversationId: conv.id,
      channel: msg.channel,
      contactName: msg.contactName,
      contactAddress: msg.contactAddress,
      clientId: msg.clientId ?? conv.clientId,
      text: msg.text,
      attachments: msg.attachments,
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
      extraSystemContext: intakeResult?.promptAddon ?? null,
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
    attachmentFileId?: string | null;
    preparedByName?: string | null;
  }): PendingDraft {
    const draft = this.drafts.insert(input);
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

  createManualDraft(input: {
    conversationId: string;
    channel: ChannelType;
    subject: string | null;
    suggestedReply: string;
    reason: string;
    attachmentFileId?: string | null;
    preparedByName?: string | null;
  }): PendingDraft {
    return this.createDraft({
      conversationId: input.conversationId,
      channel: input.channel,
      incomingMessageId: null,
      subject: input.subject,
      inReplyTo: null,
      referencesHeader: null,
      suggestedReply: input.suggestedReply,
      confidence: 1,
      action: "draft",
      reason: input.reason,
      matchedGuidelineIds: [],
      attachmentFileId: input.attachmentFileId ?? null,
      preparedByName: input.preparedByName ?? null,
    });
  }

  listDrafts(status?: PendingDraftStatus): PendingDraft[] {
    return this.drafts.list(status);
  }

  getDraftById(id: string): PendingDraft | null {
    return this.drafts.getById(id);
  }

  getPendingDraftByCode(code: string): PendingDraft | null {
    return this.drafts.getPendingByCode(code);
  }

  editPendingDraft(
    id: string,
    editedReply: string,
    preparedByName?: string | null,
  ): PendingDraft | null {
    const draft = this.drafts.getById(id);
    if (!draft || draft.status !== "pending") {
      return null;
    }
    const updated = this.drafts.updatePendingText(id, editedReply, preparedByName);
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
    const draft = this.drafts.getById(id);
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
      attachmentFileId: draft.attachmentFileId ?? null,
      isAutomated: false,
      actorName: reviewedByName ?? null,
    });

    const resolvedAt = new Date().toISOString();
    const updated = this.drafts.markApproved(
      id,
      editedReply?.trim() ?? draft.editedReply ?? null,
      reviewedByName ?? null,
      resolvedAt,
    );
    if (updated) {
      this.emitEvent({ type: "draft:updated", payload: updated, timestamp: resolvedAt });
    }
    return updated;
  }

  rejectDraft(id: string, reviewedByName?: string | null): PendingDraft | null {
    const draft = this.drafts.getById(id);
    if (!draft || draft.status !== "pending") {
      return null;
    }
    const resolvedAt = new Date().toISOString();
    const updated = this.drafts.markRejected(id, reviewedByName ?? null, resolvedAt);
    if (updated) {
      this.emitEvent({ type: "draft:updated", payload: updated, timestamp: resolvedAt });
    }
    return updated;
  }
}
