import { z } from "zod";
import { ChannelTypeSchema } from "./entities.js";

// --- DJEN / Comunica PJe Publications ---

export const DjenPublicationStatusSchema = z.enum(["new", "reviewed", "drafted"]);
export type DjenPublicationStatus = z.infer<typeof DjenPublicationStatusSchema>;

export const DjenPublicationSchema = z.object({
  id: z.string(),
  externalId: z.string(),
  cnjNumber: z.string().nullable(),
  caseId: z.string().nullable(),
  caseTitle: z.string().nullable().optional(),
  court: z.string().nullable(),
  publicationDate: z.string(),
  summary: z.string(),
  rawText: z.string(),
  oabNumber: z.string(),
  oabState: z.string(),
  status: DjenPublicationStatusSchema,
  createdAt: z.string(),
});
export type DjenPublication = z.infer<typeof DjenPublicationSchema>;

export const DjenSyncRequestSchema = z.object({
  oabNumber: z.string().trim().max(30).optional(),
  oabState: z.string().trim().max(2).optional(),
  daysBack: z.number().int().min(1).max(30).optional(),
});
export type DjenSyncRequest = z.infer<typeof DjenSyncRequestSchema>;

export const DjenSyncResultSchema = z.object({
  ok: z.boolean(),
  fetched: z.number().int().nonnegative(),
  inserted: z.number().int().nonnegative(),
  linkedToCases: z.number().int().nonnegative(),
  pagesFetched: z.number().int().nonnegative().optional(),
  truncated: z.boolean().optional(),
  message: z.string(),
});
export type DjenSyncResult = z.infer<typeof DjenSyncResultSchema>;

export const DjenSyncStatusSchema = z.object({
  lastSyncAt: z.string().nullable(),
  lastOk: z.boolean().nullable(),
  lastMessage: z.string().nullable(),
  lastInserted: z.number().int().nonnegative(),
  lastTruncated: z.boolean(),
});
export type DjenSyncStatus = z.infer<typeof DjenSyncStatusSchema>;

export const DatajudBatchSyncResultSchema = z.object({
  totalEligible: z.number().int().nonnegative(),
  synced: z.number().int().nonnegative(),
  updated: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  errors: z.array(z.object({ caseId: z.string(), title: z.string(), message: z.string() })),
});
export type DatajudBatchSyncResult = z.infer<typeof DatajudBatchSyncResultSchema>;

export const BrowserClipRequestSchema = z.object({
  cnjNumber: z.string().trim().max(40).optional(),
  title: z.string().trim().max(200).optional(),
  sourceUrl: z.string().trim().max(1000).optional(),
  movementText: z.string().trim().min(1).max(12000),
  createCaseIfMissing: z.boolean().optional(),
  createCopilotDraft: z.boolean().optional(),
  channel: ChannelTypeSchema.optional(),
});
export type BrowserClipRequest = z.infer<typeof BrowserClipRequestSchema>;

export const BrowserClipResponseSchema = z.object({
  caseId: z.string(),
  caseCreated: z.boolean(),
  translatedText: z.string().nullable(),
  draftId: z.string().nullable(),
});
export type BrowserClipResponse = z.infer<typeof BrowserClipResponseSchema>;

// --- Documents & Local RAG (SQLite FTS5) ---

export const CaseDocumentSchema = z.object({
  id: z.string(),
  caseId: z.string().nullable(),
  caseTitle: z.string().nullable().optional(),
  clientId: z.string().nullable(),
  title: z.string().min(1),
  filename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  extractedTextPreview: z.string().optional(),
  extractedTextLength: z.number().int().nonnegative().optional(),
  tags: z.array(z.string()),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CaseDocument = z.infer<typeof CaseDocumentSchema>;

export const CreateCaseDocumentSchema = z.object({
  caseId: z.string().trim().min(1).nullable().optional(),
  clientId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(200),
  filename: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(120).optional(),
  contentBase64: z.string().max(7_000_000).optional(),
  contentText: z.string().max(500_000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
});
export type CreateCaseDocument = z.infer<typeof CreateCaseDocumentSchema>;

export const AskDocumentsRequestSchema = z.object({
  question: z.string().trim().min(2).max(2000),
  caseId: z.string().trim().min(1).nullable().optional(),
  includeOfficeLibrary: z.boolean().optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  documentIds: z.array(z.string().trim().min(1).max(64)).max(50).optional(),
});
export type AskDocumentsRequest = z.infer<typeof AskDocumentsRequestSchema>;

export const AskDocumentsResponseSchema = z.object({
  answer: z.string(),
  sources: z.array(
    z.object({
      documentId: z.string(),
      title: z.string(),
      filename: z.string(),
      snippet: z.string(),
    }),
  ),
  usedFallback: z.boolean().optional(),
});
export type AskDocumentsResponse = z.infer<typeof AskDocumentsResponseSchema>;

// --- CRM / Leads Kanban ---

export const LeadStageSchema = z.enum(["new", "triage", "meeting", "proposal", "won", "lost"]);
export type LeadStage = z.infer<typeof LeadStageSchema>;

export const LeadUrgencySchema = z.enum(["low", "medium", "high"]);
export type LeadUrgency = z.infer<typeof LeadUrgencySchema>;

export const LeadSourceSchema = z.enum(["whatsapp", "email", "manual", "referral"]);
export type LeadSource = z.infer<typeof LeadSourceSchema>;

export const LeadSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  source: LeadSourceSchema,
  area: z.string().nullable(),
  stage: LeadStageSchema,
  urgency: LeadUrgencySchema,
  estimatedValueBrl: z.number().nonnegative().nullable(),
  notes: z.string().nullable(),
  conversationId: z.string().nullable(),
  clientId: z.string().nullable(),
  playbookId: z.string().nullable().optional(),
  contractTemplateId: z.string().nullable().optional(),
  qualificationJson: z.string().nullable().optional(),
  signatureMethod: z
    .enum(["whatsapp_photo", "email_scan", "digital_pdf", "in_person"])
    .nullable()
    .optional(),
  signedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Lead = z.infer<typeof LeadSchema>;

export const CreateLeadSchema = z.object({
  name: z.string().trim().min(1).max(150),
  phone: z.string().trim().max(40).nullable().optional(),
  email: z.string().trim().email().or(z.literal("")).nullable().optional(),
  source: LeadSourceSchema.optional(),
  area: z.string().trim().max(100).nullable().optional(),
  stage: LeadStageSchema.optional(),
  urgency: LeadUrgencySchema.optional(),
  estimatedValueBrl: z.number().nonnegative().max(100_000_000).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  conversationId: z.string().trim().min(1).nullable().optional(),
});
export type CreateLead = z.infer<typeof CreateLeadSchema>;

export const UpdateLeadSchema = CreateLeadSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided" },
);
export type UpdateLead = z.infer<typeof UpdateLeadSchema>;

export const ConvertLeadRequestSchema = z.object({
  createInitialCase: z.boolean().optional(),
  caseTitle: z.string().trim().min(1).max(200).optional(),
  cnjNumber: z.string().trim().max(40).optional(),
});
export type ConvertLeadRequest = z.infer<typeof ConvertLeadRequestSchema>;

export const ConvertLeadResponseSchema = z.object({
  lead: LeadSchema,
  clientId: z.string(),
  caseId: z.string().nullable(),
});
export type ConvertLeadResponse = z.infer<typeof ConvertLeadResponseSchema>;
