import { AIDecisionSchema, type AIDecision } from "@newrome/shared";
import type { ConversationTurn } from "./ai-prompts.js";
import { validateAiBaseUrl } from "./provider-factory.js";

export const OLLAMA_DEFAULT_ORIGIN = "http://127.0.0.1:11434";
export const OLLAMA_DEFAULT_KEEP_ALIVE = "30m";
export const OLLAMA_CALIBRATED_OPTIONS = {
  temperature: 0.2,
  top_p: 0.9,
  repeat_penalty: 1.1,
  num_ctx: 4096,
} as const;

const AI_DECISION_JSON_SCHEMA = {
  type: "object",
  properties: {
    action: { type: "string", enum: ["reply", "draft", "ignore", "escalate"] },
    confidence: { type: "number", minimum: 0, maximum: 1 },
    matchedGuidelineIds: { type: "array", items: { type: "string" } },
    replyText: { type: ["string", "null"] },
    reason: { type: "string" },
  },
  required: ["action", "confidence", "matchedGuidelineIds", "replyText", "reason"],
} as const;

export function isStrictLoopbackAiUrl(rawUrl?: string | null): boolean {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return true; // Defaults to http://127.0.0.1:11434
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

export function normalizeOllamaNativeBaseUrl(rawUrl?: string | null): string {
  const validated = validateAiBaseUrl(rawUrl);
  const base = (validated ?? OLLAMA_DEFAULT_ORIGIN).replace(/\/+$/, "");
  return base.replace(/\/v1$/i, "");
}

export function stripThinkBlocks(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

interface OllamaChatResponse {
  message?: { content?: string };
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

async function callOllamaChat(params: {
  baseUrl?: string | null;
  model: string;
  messages: Array<{ role: "system" | "user" | "assistant"; content: string }>;
  timeoutMs: number;
  maxOutputTokens?: number;
  format?: Record<string, unknown>;
  keepAlive?: string;
  fetchFn?: typeof fetch;
}): Promise<{ content: string; inputTokens: number; outputTokens: number }> {
  const origin = normalizeOllamaNativeBaseUrl(params.baseUrl);
  const fetcher = params.fetchFn ?? fetch;

  const res = await fetcher(`${origin}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      stream: false,
      think: false,
      keep_alive: params.keepAlive ?? OLLAMA_DEFAULT_KEEP_ALIVE,
      ...(params.format ? { format: params.format } : {}),
      options: {
        ...OLLAMA_CALIBRATED_OPTIONS,
        num_predict: params.maxOutputTokens ?? 1024,
      },
    }),
    signal: AbortSignal.timeout(params.timeoutMs),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Ollama HTTP ${res.status}${errText ? `: ${errText.slice(0, 240)}` : ""}`);
  }

  const data = (await res.json()) as OllamaChatResponse;
  if (data.error) {
    throw new Error(`Ollama error: ${data.error}`);
  }
  const rawContent = data.message?.content ?? "";
  return {
    content: stripThinkBlocks(rawContent),
    inputTokens: typeof data.prompt_eval_count === "number" ? data.prompt_eval_count : 0,
    outputTokens: typeof data.eval_count === "number" ? data.eval_count : 0,
  };
}

function extractFirstJsonObject(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) return trimmed;
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return trimmed.slice(start, end + 1);
  }
  return trimmed;
}

export async function runOllamaDecision(params: {
  baseUrl?: string | null;
  model: string;
  system: string;
  messages: ConversationTurn[];
  timeoutMs: number;
  maxOutputTokens?: number;
  fetchFn?: typeof fetch;
}): Promise<{ output: AIDecision; inputTokens: number; outputTokens: number }> {
  const { content, inputTokens, outputTokens } = await callOllamaChat({
    baseUrl: params.baseUrl,
    model: params.model,
    messages: [{ role: "system", content: params.system }, ...params.messages],
    timeoutMs: params.timeoutMs,
    maxOutputTokens: params.maxOutputTokens,
    format: AI_DECISION_JSON_SCHEMA as unknown as Record<string, unknown>,
    fetchFn: params.fetchFn,
  });

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(extractFirstJsonObject(content));
  } catch {
    throw new Error(`Ollama returned non-JSON decision output: "${content.slice(0, 160)}"`);
  }

  const output = AIDecisionSchema.parse(parsedRaw);
  return { output, inputTokens, outputTokens };
}

export async function runOllamaPlainText(params: {
  baseUrl?: string | null;
  model: string;
  system: string;
  userPrompt: string;
  timeoutMs: number;
  maxOutputTokens?: number;
  fetchFn?: typeof fetch;
}): Promise<{ text: string; inputTokens: number; outputTokens: number }> {
  const { content, inputTokens, outputTokens } = await callOllamaChat({
    baseUrl: params.baseUrl,
    model: params.model,
    messages: [
      { role: "system", content: params.system },
      { role: "user", content: params.userPrompt },
    ],
    timeoutMs: params.timeoutMs,
    maxOutputTokens: params.maxOutputTokens,
    fetchFn: params.fetchFn,
  });

  return { text: content, inputTokens, outputTokens };
}
