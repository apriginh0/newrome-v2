import { z } from "zod";

export const AIProviderTypeSchema = z.enum([
  "openai",
  "google",
  "anthropic",
  "openai-compatible",
  "ollama",
  "cli",
]);
export type AIProviderType = z.infer<typeof AIProviderTypeSchema>;

export const CliToolIdSchema = z.enum(["antigravity", "claude", "codex"]);
export type CliToolId = z.infer<typeof CliToolIdSchema>;

export const CliToolStatusSchema = z.object({
  id: CliToolIdSchema,
  label: z.string(),
  command: z.string(),
  available: z.boolean(),
  loginCommand: z.string(),
  subscriptionHint: z.string(),
});
export type CliToolStatus = z.infer<typeof CliToolStatusSchema>;

export const OllamaInstallPhaseSchema = z.enum([
  "idle",
  "checking",
  "pulling",
  "calibrating",
  "warming_up",
  "ready",
  "error",
  "cancelled",
]);
export type OllamaInstallPhase = z.infer<typeof OllamaInstallPhaseSchema>;

export const OllamaInstallProgressSchema = z.object({
  phase: OllamaInstallPhaseSchema,
  percent: z.number().min(0).max(100),
  downloadedGb: z.number().nonnegative(),
  totalGb: z.number().nonnegative(),
  message: z.string(),
  error: z.string().nullable(),
  updatedAt: z.string(),
});
export type OllamaInstallProgress = z.infer<typeof OllamaInstallProgressSchema>;

export const OllamaSystemStatusSchema = z.object({
  totalRamGb: z.number().nonnegative(),
  freeRamGb: z.number().nonnegative(),
  minRamGb: z.number().positive(),
  ramEligible: z.boolean(),
  freeDiskGb: z.number().nonnegative().nullable(),
  minDiskGb: z.number().positive(),
  diskEligible: z.boolean(),
  ollamaRunning: z.boolean(),
  ollamaVersion: z.string().nullable(),
  baseModelName: z.string(),
  calibratedModelName: z.string(),
  baseModelInstalled: z.boolean(),
  calibratedModelInstalled: z.boolean(),
  installedModels: z.array(z.string()),
  platform: z.string(),
  docsInstallUrl: z.string(),
  installProgress: OllamaInstallProgressSchema,
});
export type OllamaSystemStatus = z.infer<typeof OllamaSystemStatusSchema>;

export const OperationModeSchema = z.enum(["simulation", "copilot", "autonomous", "hybrid"]);
export type OperationMode = z.infer<typeof OperationModeSchema>;

export const AIDecisionActionSchema = z.enum(["reply", "draft", "ignore", "escalate"]);
export type AIDecisionAction = z.infer<typeof AIDecisionActionSchema>;

export const AIDecisionSchema = z.object({
  action: AIDecisionActionSchema,
  confidence: z.number().min(0).max(1),
  matchedGuidelineIds: z.array(z.string()).default([]),
  replyText: z.string().nullable().default(null),
  reason: z.string().min(1),
});
export type AIDecision = z.infer<typeof AIDecisionSchema>;

export const AIAuditLogSchema = z.object({
  id: z.string(),
  conversationId: z.string().nullable(),
  channel: z.enum(["email", "whatsapp", "test"]),
  mode: OperationModeSchema,
  provider: AIProviderTypeSchema,
  model: z.string(),
  promptVersion: z.string(),
  action: AIDecisionActionSchema,
  confidence: z.number().min(0).max(1),
  reason: z.string(),
  inputTokens: z.number().int().nonnegative(),
  outputTokens: z.number().int().nonnegative(),
  estimatedCostUsd: z.number().nonnegative(),
  guardrailBlocked: z.boolean(),
  guardrailReason: z.string().nullable(),
  piiMasked: z.boolean(),
  simulatedReply: z.string().nullable(),
  createdAt: z.string(),
});
export type AIAuditLog = z.infer<typeof AIAuditLogSchema>;

export const AIAuditSummarySchema = z.object({
  totalCalls: z.number().int().nonnegative(),
  totalInputTokens: z.number().int().nonnegative(),
  totalOutputTokens: z.number().int().nonnegative(),
  totalEstimatedCostUsd: z.number().nonnegative(),
  guardrailBlocks: z.number().int().nonnegative(),
  simulationsCount: z.number().int().nonnegative(),
  byAction: z.record(z.string(), z.number().int().nonnegative()),
  autoRepliedCount: z.number().int().nonnegative().optional(),
  copilotApprovedCount: z.number().int().nonnegative().optional(),
  estimatedMinutesSaved: z.number().nonnegative().optional(),
});
export type AIAuditSummary = z.infer<typeof AIAuditSummarySchema>;

export const GuidelineEvalCaseSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  inputMessage: z.string().min(1),
  expectedAction: AIDecisionActionSchema,
  expectedSubstring: z.string().nullable().default(null),
  lastPassed: z.boolean().nullable().default(null),
  lastActualAction: AIDecisionActionSchema.nullable().default(null),
  lastRunAt: z.string().nullable().default(null),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type GuidelineEvalCase = z.infer<typeof GuidelineEvalCaseSchema>;

export const CreateGuidelineEvalCaseSchema = z.object({
  name: z.string().trim().min(1).max(120),
  inputMessage: z.string().trim().min(1).max(2000),
  expectedAction: AIDecisionActionSchema,
  expectedSubstring: z.string().trim().max(500).nullable().optional(),
});
export type CreateGuidelineEvalCase = z.infer<typeof CreateGuidelineEvalCaseSchema>;

export const GuidelineEvalResultSchema = z.object({
  caseId: z.string(),
  name: z.string(),
  passed: z.boolean(),
  expectedAction: AIDecisionActionSchema,
  actualAction: AIDecisionActionSchema,
  confidence: z.number().min(0).max(1),
  replyText: z.string().nullable(),
  reason: z.string(),
  failureDetail: z.string().nullable(),
});
export type GuidelineEvalResult = z.infer<typeof GuidelineEvalResultSchema>;

export const AITestChatRequestSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string(),
      }),
    )
    .max(20)
    .optional(),
});
export type AITestChatRequest = z.infer<typeof AITestChatRequestSchema>;

export const AITestConnectionRequestSchema = z.object({
  provider: AIProviderTypeSchema.optional(),
  model: z.string().trim().min(1).max(120).optional(),
  baseUrl: z.string().trim().max(500).optional(),
  apiKey: z.string().trim().max(500).optional(),
  cliTool: CliToolIdSchema.optional(),
});
export type AITestConnectionRequest = z.infer<typeof AITestConnectionRequestSchema>;
