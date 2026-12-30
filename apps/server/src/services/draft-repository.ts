import crypto from "node:crypto";
import { nanoid } from "nanoid";
import type { ChannelType, PendingDraft, PendingDraftStatus } from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";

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
  attachment_file_id?: string | null;
  attachment_filename?: string | null;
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
    attachmentFileId: row.attachment_file_id ?? null,
    attachmentFilename: row.attachment_filename ?? null,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at,
  };
}

function generateApprovalCode(): string {
  return crypto.randomBytes(2).toString("hex").toUpperCase();
}

export class DraftRepository {
  constructor(private readonly db: DatabaseDriver) {}

  insert(input: {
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
    const id = nanoid();
    const approvalCode = generateApprovalCode();
    const createdAt = new Date().toISOString();

    this.db.run(
      `INSERT INTO pending_drafts
       (id, conversation_id, channel, incoming_message_id, subject, in_reply_to, references_header,
        suggested_reply, edited_reply, confidence, action, reason, matched_guideline_ids_json,
        status, approval_code, prepared_by_name, attachment_file_id, created_at, resolved_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, NULL)`,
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
      input.preparedByName ?? null,
      input.attachmentFileId ?? null,
      createdAt,
    );

    const draft = this.getById(id);
    if (!draft) {
      throw new Error("Failed to read created draft");
    }
    return draft;
  }

  list(status?: PendingDraftStatus): PendingDraft[] {
    const where = status ? "WHERE d.status = ?" : "";
    const params = status ? [status] : [];
    return this.db
      .all<DraftRow>(
        `SELECT d.*, m.body as incoming_text, c.contact_name, c.contact_address, cf.filename as attachment_filename
         FROM pending_drafts d
         LEFT JOIN messages m ON m.id = d.incoming_message_id
         LEFT JOIN conversations c ON c.id = d.conversation_id
         LEFT JOIN client_files cf ON cf.id = d.attachment_file_id
         ${where}
         ORDER BY d.created_at DESC`,
        ...params,
      )
      .map(mapDraft);
  }

  getById(id: string): PendingDraft | null {
    const row = this.db.get<DraftRow>(
      `SELECT d.*, m.body as incoming_text, c.contact_name, c.contact_address, cf.filename as attachment_filename
       FROM pending_drafts d
       LEFT JOIN messages m ON m.id = d.incoming_message_id
       LEFT JOIN conversations c ON c.id = d.conversation_id
       LEFT JOIN client_files cf ON cf.id = d.attachment_file_id
       WHERE d.id = ?`,
      id,
    );
    return row ? mapDraft(row) : null;
  }

  getPendingByCode(code: string): PendingDraft | null {
    const row = this.db.get<DraftRow>(
      `SELECT d.*, m.body as incoming_text, c.contact_name, c.contact_address, cf.filename as attachment_filename
       FROM pending_drafts d
       LEFT JOIN messages m ON m.id = d.incoming_message_id
       LEFT JOIN conversations c ON c.id = d.conversation_id
       LEFT JOIN client_files cf ON cf.id = d.attachment_file_id
       WHERE upper(d.approval_code) = ? AND d.status = 'pending'
       ORDER BY d.created_at DESC
       LIMIT 1`,
      code.trim().toUpperCase(),
    );
    return row ? mapDraft(row) : null;
  }

  updatePendingText(
    id: string,
    editedReply: string,
    preparedByName?: string | null,
  ): PendingDraft | null {
    this.db.run(
      `UPDATE pending_drafts SET edited_reply = ?, prepared_by_name = COALESCE(?, prepared_by_name) WHERE id = ?`,
      editedReply.trim(),
      preparedByName ?? null,
      id,
    );
    return this.getById(id);
  }

  markApproved(
    id: string,
    editedReply: string | null,
    reviewedByName: string | null,
    resolvedAt: string,
  ): PendingDraft | null {
    this.db.run(
      `UPDATE pending_drafts SET status = 'approved', edited_reply = ?, reviewed_by_name = ?, resolved_at = ? WHERE id = ?`,
      editedReply,
      reviewedByName,
      resolvedAt,
      id,
    );
    return this.getById(id);
  }

  markRejected(id: string, reviewedByName: string | null, resolvedAt: string): PendingDraft | null {
    this.db.run(
      "UPDATE pending_drafts SET status = 'rejected', reviewed_by_name = ?, resolved_at = ? WHERE id = ?",
      reviewedByName,
      resolvedAt,
      id,
    );
    return this.getById(id);
  }
}
