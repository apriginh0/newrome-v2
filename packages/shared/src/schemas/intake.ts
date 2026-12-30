import { z } from "zod";
import { ChannelTypeSchema } from "./entities.js";

// --- Contract Templates ---

export const ContractTemplateSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  area: z.string().min(1),
  description: z.string().nullable(),
  filename: z.string().nullable(),
  mimeType: z.string().nullable(),
  sizeBytes: z.number().int().nonnegative(),
  hasOriginalFile: z.boolean(),
  extractedText: z.string(),
  plainLanguageSummary: z.string(),
  fillableTemplateText: z.string().nullable(),
  essentialChecklist: z.array(z.string()),
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ContractTemplate = z.infer<typeof ContractTemplateSchema>;

export const CreateContractTemplateSchema = z.object({
  title: z.string().trim().min(2).max(160),
  area: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).nullable().optional(),
  filename: z.string().trim().max(200).nullable().optional(),
  mimeType: z.string().trim().max(120).nullable().optional(),
  contentBase64: z.string().max(14_000_000).optional(),
  contentText: z.string().max(300_000).optional(),
  plainLanguageSummary: z.string().trim().max(8000).optional(),
  fillableTemplateText: z.string().max(300_000).nullable().optional(),
  essentialChecklist: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  active: z.boolean().optional(),
});
export type CreateContractTemplate = z.infer<typeof CreateContractTemplateSchema>;

export const UpdateContractTemplateSchema = CreateContractTemplateSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided" },
);
export type UpdateContractTemplate = z.infer<typeof UpdateContractTemplateSchema>;

// --- Intake Playbooks (Factory & Custom Triage Question Scripts) ---

export const IntakeQuestionPhaseSchema = z.enum(["opening", "triage", "qualification"]);
export type IntakeQuestionPhase = z.infer<typeof IntakeQuestionPhaseSchema>;

export const IntakeQuestionSchema = z.object({
  id: z.string().min(1).max(64),
  phase: IntakeQuestionPhaseSchema,
  prompt: z.string().trim().min(2).max(500),
  enabled: z.boolean().default(true),
  isCustom: z.boolean().default(false),
  order: z.number().int().nonnegative(),
});
export type IntakeQuestion = z.infer<typeof IntakeQuestionSchema>;

export const IntakePlaybookSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string().min(1),
  area: z.string().min(1),
  description: z.string().nullable(),
  contractTemplateId: z.string().nullable(),
  triggerKeywords: z.array(z.string()),
  questions: z.array(IntakeQuestionSchema),
  essentialChecklist: z.array(z.string()),
  enabled: z.boolean(),
  isSystemDefault: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type IntakePlaybook = z.infer<typeof IntakePlaybookSchema>;

export const CreateIntakePlaybookSchema = z.object({
  name: z.string().trim().min(2).max(140),
  area: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).nullable().optional(),
  contractTemplateId: z.string().trim().min(1).nullable().optional(),
  triggerKeywords: z.array(z.string().trim().min(1).max(60)).max(40).optional(),
  questions: z.array(IntakeQuestionSchema).max(40),
  essentialChecklist: z.array(z.string().trim().min(1).max(120)).max(20).optional(),
  enabled: z.boolean().optional(),
});
export type CreateIntakePlaybook = z.infer<typeof CreateIntakePlaybookSchema>;

export const UpdateIntakePlaybookSchema = CreateIntakePlaybookSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided" },
);
export type UpdateIntakePlaybook = z.infer<typeof UpdateIntakePlaybookSchema>;

// --- Lead Qualification & Signature Flow ---

export const SignatureMethodSchema = z.enum([
  "whatsapp_photo",
  "email_scan",
  "digital_pdf",
  "in_person",
]);
export type SignatureMethod = z.infer<typeof SignatureMethodSchema>;

export const LeadQualificationSchema = z.object({
  fullName: z.string().trim().max(180).optional(),
  nationality: z.string().trim().max(80).optional(),
  maritalStatus: z.string().trim().max(80).optional(),
  profession: z.string().trim().max(120).optional(),
  rg: z.string().trim().max(40).optional(),
  cpf: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
  cityState: z.string().trim().max(120).optional(),
  forSomeoneElse: z.boolean().optional(),
  representedPersonName: z.string().trim().max(180).optional(),
  caseSummary: z.string().trim().max(4000).optional(),
  contractAgreed: z.boolean().optional(),
});
export type LeadQualification = z.infer<typeof LeadQualificationSchema>;

export const UpdateLeadQualificationRequestSchema = z.object({
  playbookId: z.string().trim().min(1).nullable().optional(),
  contractTemplateId: z.string().trim().min(1).nullable().optional(),
  qualification: LeadQualificationSchema,
});
export type UpdateLeadQualificationRequest = z.infer<typeof UpdateLeadQualificationRequestSchema>;

export const PrepareContractProposalRequestSchema = z.object({
  contractTemplateId: z.string().trim().min(1).optional(),
  channel: ChannelTypeSchema.optional(),
  useOriginalPdf: z.boolean().optional(),
  customMessage: z.string().trim().max(4000).optional(),
  officeCity: z.string().trim().max(120).optional(),
});
export type PrepareContractProposalRequest = z.infer<typeof PrepareContractProposalRequestSchema>;

export const ConfirmSignedContractRequestSchema = z.object({
  signatureMethod: SignatureMethodSchema,
  fileId: z.string().trim().min(1).optional(),
  filename: z.string().trim().max(200).optional(),
  mimeType: z.string().trim().max(120).optional(),
  contentBase64: z.string().max(14_000_000).optional(),
  notes: z.string().trim().max(1000).optional(),
  createInitialCase: z.boolean().optional(),
});
export type ConfirmSignedContractRequest = z.infer<typeof ConfirmSignedContractRequestSchema>;

// --- Client File Vault & Extensible Essential Checklist ---

export const ClientFileOriginSchema = z.enum([
  "whatsapp",
  "email",
  "upload",
  "in_person",
  "generated",
]);
export type ClientFileOrigin = z.infer<typeof ClientFileOriginSchema>;

export const ClientFileStatusSchema = z.enum(["received", "verified", "rejected_illegible"]);
export type ClientFileStatus = z.infer<typeof ClientFileStatusSchema>;

export const ClientFileSchema = z.object({
  id: z.string(),
  clientId: z.string().nullable(),
  leadId: z.string().nullable(),
  conversationId: z.string().nullable(),
  checklistItemId: z.string().nullable(),
  category: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  origin: ClientFileOriginSchema,
  status: ClientFileStatusSchema,
  notes: z.string().nullable(),
  createdAt: z.string(),
});
export type ClientFile = z.infer<typeof ClientFileSchema>;

export const UploadClientFileRequestSchema = z.object({
  filename: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(120).optional(),
  contentBase64: z.string().min(1).max(14_000_000),
  category: z.string().trim().min(1).max(120).optional(),
  origin: ClientFileOriginSchema.optional(),
  checklistItemId: z.string().trim().min(1).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});
export type UploadClientFileRequest = z.infer<typeof UploadClientFileRequestSchema>;

export const UpdateClientFileRequestSchema = z.object({
  category: z.string().trim().min(1).max(120).optional(),
  status: ClientFileStatusSchema.optional(),
  checklistItemId: z.string().trim().min(1).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});
export type UpdateClientFileRequest = z.infer<typeof UpdateClientFileRequestSchema>;

export const ChecklistItemStatusSchema = z.enum(["pending", "received", "in_person", "waived"]);
export type ChecklistItemStatus = z.infer<typeof ChecklistItemStatusSchema>;

export const ClientChecklistItemSchema = z.object({
  id: z.string(),
  clientId: z.string().nullable(),
  leadId: z.string().nullable(),
  label: z.string().min(1),
  status: ChecklistItemStatusSchema,
  isEssential: z.boolean(),
  fileId: z.string().nullable(),
  receivedOrigin: ClientFileOriginSchema.nullable(),
  receivedAt: z.string().nullable(),
  notes: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ClientChecklistItem = z.infer<typeof ClientChecklistItemSchema>;

export const CreateChecklistItemRequestSchema = z.object({
  label: z.string().trim().min(2).max(140),
  isEssential: z.boolean().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type CreateChecklistItemRequest = z.infer<typeof CreateChecklistItemRequestSchema>;

export const UpdateChecklistItemRequestSchema = z.object({
  label: z.string().trim().min(2).max(140).optional(),
  status: ChecklistItemStatusSchema.optional(),
  fileId: z.string().trim().min(1).nullable().optional(),
  receivedOrigin: ClientFileOriginSchema.nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});
export type UpdateChecklistItemRequest = z.infer<typeof UpdateChecklistItemRequestSchema>;

export const RequestPendingDocsRequestSchema = z.object({
  channel: ChannelTypeSchema.optional(),
});
export type RequestPendingDocsRequest = z.infer<typeof RequestPendingDocsRequestSchema>;

export const ClientFolderSummarySchema = z.object({
  ownerType: z.enum(["client", "lead"]),
  ownerId: z.string(),
  folderPath: z.string(),
  totalChecklist: z.number().int().nonnegative(),
  receivedChecklist: z.number().int().nonnegative(),
  pendingChecklist: z.number().int().nonnegative(),
  files: z.array(ClientFileSchema),
  checklist: z.array(ClientChecklistItemSchema),
});
export type ClientFolderSummary = z.infer<typeof ClientFolderSummarySchema>;
