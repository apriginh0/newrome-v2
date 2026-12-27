import { z } from "zod";
import { AIProviderTypeSchema, CliToolIdSchema, OperationModeSchema } from "./ai.js";

export const ContactFilterModeSchema = z.enum(["registered_only", "all", "blocklist"]);
export type ContactFilterMode = z.infer<typeof ContactFilterModeSchema>;

export const OutsideHoursBehaviorSchema = z.enum(["ignore", "copilot", "auto_reply_message"]);
export type OutsideHoursBehavior = z.infer<typeof OutsideHoursBehaviorSchema>;

export const BusinessDayScheduleSchema = z.object({
  enabled: z.boolean(),
  start: z.string().regex(/^\d{2}:\d{2}$/),
  end: z.string().regex(/^\d{2}:\d{2}$/),
});

export const BusinessHoursSchema = z.object({
  enabled: z.boolean(),
  timezone: z.string().min(1),
  days: z.record(z.string().regex(/^[0-6]$/), BusinessDayScheduleSchema),
  outsideBehavior: OutsideHoursBehaviorSchema,
  outsideMessage: z.string().max(1000),
});
export type BusinessHours = z.infer<typeof BusinessHoursSchema>;

export const AISettingsSchema = z.object({
  provider: AIProviderTypeSchema,
  model: z.string().min(1),
  baseUrl: z.string(),
  cliTool: CliToolIdSchema.optional(),
  timeoutMs: z.number().int().min(2000).max(120000),
  maxReplyChars: z.number().int().min(100).max(4000),
  maxOutputTokens: z.number().int().min(128).max(8192).optional(),
  dailyCostLimitUsd: z.number().min(0).max(1000).optional(),
  piiMaskingEnabled: z.boolean(),
  hasApiKey: z.boolean(),
});
export type AISettings = z.infer<typeof AISettingsSchema>;

export const OperationSettingsSchema = z.object({
  mode: OperationModeSchema,
  autoReplyMinConfidence: z.number().min(0).max(1),
  copilotMinConfidence: z.number().min(0).max(1),
  panicPaused: z.boolean(),
  botDisclosureEnabled: z.boolean().optional(),
  botDisclosureText: z.string().max(240).optional(),
  businessHours: BusinessHoursSchema,
});
export type OperationSettings = z.infer<typeof OperationSettingsSchema>;

export const EmailSettingsSchema = z.object({
  enabled: z.boolean(),
  address: z.string(),
  imapHost: z.string(),
  imapPort: z.number().int().min(1).max(65535),
  imapSecure: z.boolean(),
  smtpHost: z.string(),
  smtpPort: z.number().int().min(1).max(65535),
  smtpSecure: z.boolean(),
  pollIntervalSeconds: z.number().int().min(15).max(3600),
  contactFilterMode: ContactFilterModeSchema,
  blocklist: z.array(z.string()),
  remoteTriggerEnabled: z.boolean(),
  hasPassword: z.boolean(),
  hasRemoteTriggerPin: z.boolean(),
});
export type EmailSettings = z.infer<typeof EmailSettingsSchema>;

export const WhatsAppSettingsSchema = z.object({
  enabled: z.boolean(),
  contactFilterMode: ContactFilterModeSchema,
  blocklist: z.array(z.string()),
  ignoreGroups: z.boolean(),
  ignoreBroadcasts: z.boolean(),
  ignoreNewsletters: z.boolean(),
  debounceMs: z.number().int().min(0).max(30000),
  handoffPauseMinutes: z.number().int().min(1).max(1440),
  minDelayMs: z.number().int().min(0).max(30000),
  maxDelayMs: z.number().int().min(0).max(60000),
  sendComposing: z.boolean(),
  maxMessagesPerMinute: z.number().int().min(1).max(60),
  maxMessagesPerHour: z.number().int().min(1).max(500),
  maxMessagesPerDay: z.number().int().min(1).max(5000).default(500),
  transcribeAudioEnabled: z.boolean(),
  mobileApprovalEnabled: z.boolean(),
  ownerPhone: z.string(),
});
export type WhatsAppSettings = z.infer<typeof WhatsAppSettingsSchema>;

export const SecuritySettingsSchema = z.object({
  retentionDays: z.number().int().min(1).max(3650),
  telemetryEnabled: z.boolean().optional(),
  telemetryUrl: z.string().max(300).optional(),
  hasTelemetryToken: z.boolean().optional(),
  lanAccessEnabled: z.boolean().optional(),
  sessionIdleMinutes: z.number().int().min(5).max(720).optional(),
  sessionDailyCutoffHour: z.number().int().min(0).max(23).optional(),
  storageBackend: z.string(),
  storageSecure: z.boolean(),
  storageWarning: z.string().nullable(),
});
export type SecuritySettings = z.infer<typeof SecuritySettingsSchema>;

export const GeneralSettingsSchema = z.object({
  language: z.enum(["pt", "en"]),
  theme: z.enum(["light", "dark", "system", "olinda", "manguebeat", "cordel"]),
  defaultCountryCode: z.string().length(2),
  hasDatajudApiKey: z.boolean().optional(),
  oabNumber: z.string().max(30).optional(),
  oabState: z.string().max(2).optional(),
});
export type GeneralSettings = z.infer<typeof GeneralSettingsSchema>;

export const AppSettingsSchema = z.object({
  ai: AISettingsSchema,
  operation: OperationSettingsSchema,
  email: EmailSettingsSchema,
  whatsapp: WhatsAppSettingsSchema,
  security: SecuritySettingsSchema,
  general: GeneralSettingsSchema,
});
export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const UpdateSettingsSchema = z.object({
  ai: AISettingsSchema.omit({ hasApiKey: true })
    .partial()
    .extend({ apiKey: z.string().optional() })
    .optional(),
  operation: OperationSettingsSchema.partial()
    .extend({ businessHours: BusinessHoursSchema.partial().optional() })
    .optional(),
  email: EmailSettingsSchema.omit({ hasPassword: true, hasRemoteTriggerPin: true })
    .partial()
    .extend({
      password: z.string().optional(),
      remoteTriggerPin: z.string().optional(),
    })
    .optional(),
  whatsapp: WhatsAppSettingsSchema.partial().optional(),
  security: z
    .object({
      retentionDays: z.number().int().min(1).max(3650).optional(),
      telemetryEnabled: z.boolean().optional(),
      telemetryUrl: z.string().max(300).optional(),
      telemetryIngestToken: z.string().max(300).optional(),
      lanAccessEnabled: z.boolean().optional(),
      sessionIdleMinutes: z.number().int().min(5).max(720).optional(),
      sessionDailyCutoffHour: z.number().int().min(0).max(23).optional(),
    })
    .optional(),
  general: GeneralSettingsSchema.omit({ hasDatajudApiKey: true })
    .partial()
    .extend({ datajudApiKey: z.string().optional() })
    .optional(),
});
export type UpdateSettings = z.infer<typeof UpdateSettingsSchema>;
