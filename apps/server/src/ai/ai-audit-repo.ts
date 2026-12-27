import { nanoid } from "nanoid";
import type {
  AIAuditLog,
  AIAuditSummary,
  AIDecision,
  AIProviderType,
  OperationMode,
} from "@newrome/shared";
import type { DatabaseDriver } from "../db/driver.js";
import { PROMPT_VERSION } from "./ai-prompts.js";

interface AuditRow {
  id: string;
  conversation_id: string | null;
  channel: "email" | "whatsapp" | "test";
  mode: OperationMode;
  provider: AIProviderType;
  model: string;
  prompt_version: string;
  action: AIDecision["action"];
  confidence: number;
  reason: string;
  input_tokens: number;
  output_tokens: number;
  estimated_cost_usd: number;
  guardrail_blocked: number;
  guardrail_reason: string | null;
  pii_masked: number;
  simulated_reply: string | null;
  created_at: string;
}

function mapAudit(row: AuditRow): AIAuditLog {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    channel: row.channel,
    mode: row.mode,
    provider: row.provider,
    model: row.model,
    promptVersion: row.prompt_version,
    action: row.action,
    confidence: row.confidence,
    reason: row.reason,
    inputTokens: row.input_tokens,
    outputTokens: row.output_tokens,
    estimatedCostUsd: row.estimated_cost_usd,
    guardrailBlocked: row.guardrail_blocked === 1,
    guardrailReason: row.guardrail_reason,
    piiMasked: row.pii_masked === 1,
    simulatedReply: row.simulated_reply,
    createdAt: row.created_at,
  };
}

export function insertAuditLog(
  db: DatabaseDriver,
  entry: Omit<AIAuditLog, "id" | "promptVersion" | "createdAt">,
): AIAuditLog {
  const id = nanoid();
  const createdAt = new Date().toISOString();
  db.run(
    `INSERT INTO ai_audit_logs
     (id, conversation_id, channel, mode, provider, model, prompt_version, action, confidence, reason,
      input_tokens, output_tokens, estimated_cost_usd, guardrail_blocked, guardrail_reason, pii_masked, simulated_reply, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    entry.conversationId,
    entry.channel,
    entry.mode,
    entry.provider,
    entry.model,
    PROMPT_VERSION,
    entry.action,
    entry.confidence,
    entry.reason,
    entry.inputTokens,
    entry.outputTokens,
    entry.estimatedCostUsd,
    entry.guardrailBlocked ? 1 : 0,
    entry.guardrailReason,
    entry.piiMasked ? 1 : 0,
    entry.simulatedReply,
    createdAt,
  );

  const row = db.get<AuditRow>("SELECT * FROM ai_audit_logs WHERE id = ?", id);
  if (!row) {
    throw new Error("Failed to read audit log");
  }
  return mapAudit(row);
}

export function queryAuditLogs(db: DatabaseDriver, limit = 100): AIAuditLog[] {
  return db
    .all<AuditRow>("SELECT * FROM ai_audit_logs ORDER BY created_at DESC LIMIT ?", limit)
    .map(mapAudit);
}

export function queryAuditSummary(db: DatabaseDriver): AIAuditSummary {
  const totals = db.get<{
    totalCalls: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    totalEstimatedCostUsd: number;
    guardrailBlocks: number;
    simulationsCount: number;
  }>(`
    SELECT
      count(*) as totalCalls,
      coalesce(sum(input_tokens), 0) as totalInputTokens,
      coalesce(sum(output_tokens), 0) as totalOutputTokens,
      coalesce(sum(estimated_cost_usd), 0) as totalEstimatedCostUsd,
      coalesce(sum(guardrail_blocked), 0) as guardrailBlocks,
      coalesce(sum(CASE WHEN mode = 'simulation' THEN 1 ELSE 0 END), 0) as simulationsCount
    FROM ai_audit_logs
  `);

  const byActionRows = db.all<{ action: string; cnt: number }>(
    "SELECT action, count(*) as cnt FROM ai_audit_logs GROUP BY action",
  );
  const byAction: Record<string, number> = {};
  for (const row of byActionRows) {
    byAction[row.action] = row.cnt;
  }

  const autoRepliedCount =
    db.get<{ cnt: number }>(
      `SELECT count(*) as cnt FROM ai_audit_logs
       WHERE action = 'reply' AND mode IN ('autonomous', 'hybrid') AND guardrail_blocked = 0`,
    )?.cnt ?? 0;
  const copilotApprovedCount =
    db.get<{ cnt: number }>("SELECT count(*) as cnt FROM pending_drafts WHERE status = 'approved'")
      ?.cnt ?? 0;
  const estimatedMinutesSaved = autoRepliedCount * 3 + copilotApprovedCount * 2;

  return {
    totalCalls: totals?.totalCalls ?? 0,
    totalInputTokens: totals?.totalInputTokens ?? 0,
    totalOutputTokens: totals?.totalOutputTokens ?? 0,
    totalEstimatedCostUsd: Number((totals?.totalEstimatedCostUsd ?? 0).toFixed(6)),
    guardrailBlocks: totals?.guardrailBlocks ?? 0,
    simulationsCount: totals?.simulationsCount ?? 0,
    byAction,
    autoRepliedCount,
    copilotApprovedCount,
    estimatedMinutesSaved,
  };
}
