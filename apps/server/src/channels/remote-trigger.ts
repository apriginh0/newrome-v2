import { timingSafeTokenEqual } from "../api/auth.js";

export interface ParsedRemoteTrigger {
  matched: boolean;
  authorized: boolean;
  reason?: string;
  triggerKey?: string;
  clientName?: string;
  variables?: Record<string, string>;
}

const PT_TRIGGER_REGEX = /^aviso\s+de\s+(.+?)\s+para\s+o\s+cliente:\s*(.+)$/i;
const EN_TRIGGER_REGEX = /^trigger:\s*(.+?)\s*\|\s*client:\s*(.+)$/i;
const SUBJECT_PIN_REGEX = /\[PIN:([^\]]+)\]/i;
const BODY_PIN_REGEX = /^\s*PIN:\s*(\S+)\s*$/im;

function parseBodyVariables(body: string): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const line of body.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || /^PIN:/i.test(trimmed)) continue;
    const match = /^([A-Z][A-Z0-9_]{1,39})\s*=\s*(.+)$/.exec(trimmed);
    const key = match?.[1];
    const value = match?.[2];
    if (key && value !== undefined) {
      vars[key.toUpperCase()] = value.trim();
    }
  }
  return vars;
}

export function parseRemoteTriggerEmail(input: {
  fromAddress: string | null;
  ownerEmail: string;
  subject: string;
  body: string;
  expectedPin: string | null;
}): ParsedRemoteTrigger {
  const owner = input.ownerEmail.trim().toLowerCase();
  const from = input.fromAddress?.trim().toLowerCase() ?? null;

  if (!owner || !from || from !== owner) {
    return { matched: false, authorized: false, reason: "sender_mismatch" };
  }

  const cleanSubject = input.subject.replace(SUBJECT_PIN_REGEX, "").trim();
  const triggerMatch = PT_TRIGGER_REGEX.exec(cleanSubject) ?? EN_TRIGGER_REGEX.exec(cleanSubject);
  if (!triggerMatch) {
    return { matched: false, authorized: false, reason: "subject_not_trigger" };
  }

  const triggerKey = triggerMatch[1]?.trim().toUpperCase();
  const clientName = triggerMatch[2]?.trim();
  if (!triggerKey || !clientName) {
    return { matched: true, authorized: false, reason: "invalid_trigger_syntax" };
  }

  if (!input.expectedPin || !input.expectedPin.trim()) {
    return { matched: true, authorized: false, reason: "pin_not_configured" };
  }

  const subjectPin = SUBJECT_PIN_REGEX.exec(input.subject)?.[1]?.trim();
  const bodyPin = BODY_PIN_REGEX.exec(input.body)?.[1]?.trim();
  const providedPin = subjectPin ?? bodyPin;

  if (!providedPin || !timingSafeTokenEqual(providedPin, input.expectedPin.trim())) {
    return { matched: true, authorized: false, reason: "invalid_pin" };
  }

  return {
    matched: true,
    authorized: true,
    triggerKey,
    clientName,
    variables: parseBodyVariables(input.body),
  };
}
