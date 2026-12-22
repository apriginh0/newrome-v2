import type { PendingDraft } from "@newrome/shared";

export interface ParsedMobileApprovalCommand {
  action: "approve" | "reject";
  code: string;
}

const APPROVE_REGEX = /^(?:aprovar|approve|1)\s+#?([a-z0-9]{4})$/i;
const REJECT_REGEX = /^(?:descartar|rejeitar|reject|0)\s+#?([a-z0-9]{4})$/i;

export function parseMobileApprovalCommand(text: string): ParsedMobileApprovalCommand | null {
  const trimmed = text.trim();
  const approveMatch = APPROVE_REGEX.exec(trimmed);
  if (approveMatch?.[1]) {
    return { action: "approve", code: approveMatch[1].toUpperCase() };
  }
  const rejectMatch = REJECT_REGEX.exec(trimmed);
  if (rejectMatch?.[1]) {
    return { action: "reject", code: rejectMatch[1].toUpperCase() };
  }
  return null;
}

export function formatMobileDraftNotification(draft: PendingDraft): string {
  const who = draft.contactName ?? draft.contactAddress ?? "Cliente";
  const pct = Math.round(draft.confidence * 100);
  const incoming = draft.incomingText ? `\nMsg: "${draft.incomingText.slice(0, 200)}"` : "";
  return [
    `[NewRome Copiloto #${draft.approvalCode}]`,
    `Canal: ${draft.channel} | De: ${who} | Confiança: ${pct}%`,
    incoming,
    `Sugestão: ${draft.suggestedReply.slice(0, 500)}`,
    ``,
    `Responder: "1 ${draft.approvalCode}" (aprovar) ou "0 ${draft.approvalCode}" (descartar)`,
  ]
    .filter((line) => line !== undefined)
    .join("\n");
}
