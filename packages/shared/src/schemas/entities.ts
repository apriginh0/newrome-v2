import { z } from "zod";
import { AIDecisionActionSchema } from "./ai.js";

export const ChannelTypeSchema = z.enum(["email", "whatsapp"]);
export type ChannelType = z.infer<typeof ChannelTypeSchema>;

export const ClientSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  email: z.string().nullable(),
  whatsapp: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Client = z.infer<typeof ClientSchema>;

export const CreateClientSchema = z.object({
  name: z.string().trim().min(1).max(150),
  email: z.string().trim().email().or(z.literal("")).optional(),
  whatsapp: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(1000).optional(),
});
export type CreateClient = z.infer<typeof CreateClientSchema>;

export const UpdateClientSchema = CreateClientSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided" },
);
export type UpdateClient = z.infer<typeof UpdateClientSchema>;

export const GuidelineSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  question: z.string().min(1),
  answer: z.string().min(1),
  category: z.string().nullable(),
  enabled: z.boolean(),
  allowAutoReply: z.boolean().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Guideline = z.infer<typeof GuidelineSchema>;

export const CreateGuidelineSchema = z.object({
  title: z.string().trim().min(1).max(150).optional(),
  question: z.string().trim().min(1).max(1000),
  answer: z.string().trim().min(1).max(4000),
  category: z.string().trim().max(80).optional(),
  enabled: z.boolean().optional(),
  allowAutoReply: z.boolean().optional(),
});
export type CreateGuideline = z.infer<typeof CreateGuidelineSchema>;

export const UpdateGuidelineSchema = CreateGuidelineSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided" },
);
export type UpdateGuideline = z.infer<typeof UpdateGuidelineSchema>;

export const TemplateSchema = z.object({
  id: z.string(),
  triggerKey: z.string().min(1),
  subject: z.string().min(1),
  body: z.string().min(1),
  variables: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Template = z.infer<typeof TemplateSchema>;

export const CreateTemplateSchema = z.object({
  triggerKey: z.string().trim().min(1).max(80),
  subject: z.string().trim().min(1).max(200),
  body: z.string().trim().min(1).max(5000),
  variables: z.array(z.string().trim().min(1).max(40)).optional(),
});
export type CreateTemplate = z.infer<typeof CreateTemplateSchema>;

export const UpdateTemplateSchema = CreateTemplateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided" },
);
export type UpdateTemplate = z.infer<typeof UpdateTemplateSchema>;

export const TemplatePreviewRequestSchema = z.object({
  clientId: z.string().min(1),
  variables: z.record(z.string(), z.string()).optional(),
});
export type TemplatePreviewRequest = z.infer<typeof TemplatePreviewRequestSchema>;

export const TemplateDispatchRequestSchema = z.object({
  clientIds: z.array(z.string().min(1)).min(1).max(50),
  channels: z.array(ChannelTypeSchema).min(1),
  variables: z.record(z.string(), z.string()).optional(),
});
export type TemplateDispatchRequest = z.infer<typeof TemplateDispatchRequestSchema>;

export const TemplateDispatchLogSchema = z.object({
  id: z.string(),
  templateId: z.string(),
  clientId: z.string().nullable(),
  channel: ChannelTypeSchema,
  recipient: z.string(),
  subject: z.string(),
  renderedBody: z.string(),
  source: z.enum(["ui", "remote_email"]),
  status: z.enum(["sent", "failed", "queued"]),
  error: z.string().nullable(),
  queueItemId: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type TemplateDispatchLog = z.infer<typeof TemplateDispatchLogSchema>;

export const ConversationSchema = z.object({
  id: z.string(),
  channel: ChannelTypeSchema,
  externalId: z.string(),
  clientId: z.string().nullable(),
  contactName: z.string(),
  contactAddress: z.string(),
  lastSubject: z.string().nullable().optional(),
  humanPausedUntil: z.string().nullable(),
  lastMessageAt: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Conversation = z.infer<typeof ConversationSchema>;

export const DeliveryStatusSchema = z.enum(["queued", "sending", "sent", "failed", "cancelled"]);
export type DeliveryStatus = z.infer<typeof DeliveryStatusSchema>;

export const MessageSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  channel: ChannelTypeSchema,
  direction: z.enum(["inbound", "outbound"]),
  sender: z.string(),
  body: z.string(),
  mediaType: z.string().nullable(),
  externalMessageId: z.string().nullable(),
  isSimulation: z.boolean(),
  deliveryStatus: DeliveryStatusSchema.default("sent"),
  queueItemId: z.string().nullable().optional(),
  actorName: z.string().nullable().optional(),
  createdAt: z.string(),
});
export type Message = z.infer<typeof MessageSchema>;

export const ManualReplyRequestSchema = z.object({
  body: z.string().trim().min(1).max(4000),
});
export type ManualReplyRequest = z.infer<typeof ManualReplyRequestSchema>;

export const PendingDraftStatusSchema = z.enum(["pending", "approved", "rejected", "expired"]);
export type PendingDraftStatus = z.infer<typeof PendingDraftStatusSchema>;

export const PendingDraftSchema = z.object({
  id: z.string(),
  conversationId: z.string(),
  channel: ChannelTypeSchema,
  incomingMessageId: z.string().nullable(),
  incomingText: z.string().nullable().optional(),
  contactName: z.string().nullable().optional(),
  contactAddress: z.string().nullable().optional(),
  subject: z.string().nullable().optional(),
  inReplyTo: z.string().nullable().optional(),
  referencesHeader: z.string().nullable().optional(),
  suggestedReply: z.string(),
  editedReply: z.string().nullable(),
  confidence: z.number().min(0).max(1),
  action: AIDecisionActionSchema,
  reason: z.string(),
  matchedGuidelineIds: z.array(z.string()),
  status: PendingDraftStatusSchema,
  approvalCode: z.string(),
  preparedByName: z.string().nullable().optional(),
  reviewedByName: z.string().nullable().optional(),
  attachmentFileId: z.string().nullable().optional(),
  attachmentFilename: z.string().nullable().optional(),
  createdAt: z.string(),
  resolvedAt: z.string().nullable(),
});
export type PendingDraft = z.infer<typeof PendingDraftSchema>;

export const DraftActionRequestSchema = z.object({
  editedReply: z.string().trim().min(1).max(4000).optional(),
});
export type DraftActionRequest = z.infer<typeof DraftActionRequestSchema>;

export const PlanTierSchema = z.enum(["self_hosted", "free", "pro"]);
export type PlanTier = z.infer<typeof PlanTierSchema>;

export const PlanCapabilitiesSchema = z.object({
  tier: PlanTierSchema,
  maxClients: z.number().int().nullable(),
  maxGuidelines: z.number().int().nullable(),
  maxTemplates: z.number().int().nullable(),
  allowAutonomousModes: z.boolean(),
  allowBatchDispatch: z.boolean(),
  allowRemoteEmailTrigger: z.boolean(),
  allowCsvImportExport: z.boolean(),
});
export type PlanCapabilities = z.infer<typeof PlanCapabilitiesSchema>;

export const CsvImportResultSchema = z.object({
  imported: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
  errors: z.array(z.object({ line: z.number().int().positive(), message: z.string() })),
});
export type CsvImportResult = z.infer<typeof CsvImportResultSchema>;
