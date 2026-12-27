import { z } from "zod";
import { ChannelTypeSchema } from "./entities.js";

export const LegalCaseStatusSchema = z.enum(["active", "archived", "closed"]);
export type LegalCaseStatus = z.infer<typeof LegalCaseStatusSchema>;

export const LegalCaseSchema = z.object({
  id: z.string(),
  clientId: z.string().nullable(),
  clientName: z.string().nullable().optional(),
  title: z.string().min(1),
  cnjNumber: z.string().nullable(),
  court: z.string().nullable(),
  datajudAlias: z.string().nullable(),
  area: z.string().nullable(),
  status: LegalCaseStatusSchema,
  opposingParty: z.string().nullable(),
  notes: z.string().nullable(),
  lastMovementText: z.string().nullable(),
  lastMovementAt: z.string().nullable(),
  pendingRemindersCount: z.number().int().nonnegative().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type LegalCase = z.infer<typeof LegalCaseSchema>;

export const CreateLegalCaseSchema = z.object({
  clientId: z.string().trim().min(1).nullable().optional(),
  title: z.string().trim().min(1).max(200),
  cnjNumber: z.string().trim().max(40).nullable().optional(),
  court: z.string().trim().max(120).nullable().optional(),
  area: z.string().trim().max(100).nullable().optional(),
  status: LegalCaseStatusSchema.optional(),
  opposingParty: z.string().trim().max(200).nullable().optional(),
  notes: z.string().trim().max(4000).nullable().optional(),
  lastMovementText: z.string().trim().max(4000).nullable().optional(),
  lastMovementAt: z.string().trim().max(60).nullable().optional(),
});
export type CreateLegalCase = z.infer<typeof CreateLegalCaseSchema>;

export const UpdateLegalCaseSchema = CreateLegalCaseSchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: "At least one field must be provided" },
);
export type UpdateLegalCase = z.infer<typeof UpdateLegalCaseSchema>;

export const CaseReminderKindSchema = z.enum(["deadline", "hearing", "meeting", "task"]);
export type CaseReminderKind = z.infer<typeof CaseReminderKindSchema>;

export const CaseReminderSchema = z.object({
  id: z.string(),
  caseId: z.string(),
  caseTitle: z.string().optional(),
  clientName: z.string().nullable().optional(),
  title: z.string().min(1),
  dueAt: z.string(),
  kind: CaseReminderKindSchema,
  notes: z.string().nullable(),
  completed: z.boolean(),
  completedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type CaseReminder = z.infer<typeof CaseReminderSchema>;

const ISO_CIVIL_DATE_REGEX = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(?:T.*)?$/;

function isValidCivilDateString(value: string): boolean {
  if (!ISO_CIVIL_DATE_REGEX.test(value)) return false;
  const datePart = value.slice(0, 10);
  const [yStr, mStr, dStr] = datePart.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const CreateCaseReminderSchema = z.object({
  title: z.string().trim().min(1).max(200),
  dueAt: z.string().trim().refine(isValidCivilDateString, {
    message: "dueAt must be a valid ISO civil date in YYYY-MM-DD format",
  }),
  kind: CaseReminderKindSchema.optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});
export type CreateCaseReminder = z.infer<typeof CreateCaseReminderSchema>;

export const UpdateCaseReminderSchema = CreateCaseReminderSchema.partial()
  .extend({
    completed: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });
export type UpdateCaseReminder = z.infer<typeof UpdateCaseReminderSchema>;

export const TranslateMovementRequestSchema = z.object({
  movementText: z.string().trim().min(1).max(4000).optional(),
  createCopilotDraft: z.boolean().optional(),
  channel: z.union([ChannelTypeSchema, z.literal("both")]).optional(),
});
export type TranslateMovementRequest = z.infer<typeof TranslateMovementRequestSchema>;

export const TranslateMovementResponseSchema = z.object({
  originalText: z.string(),
  translatedText: z.string(),
  draftId: z.string().nullable(),
  draftIds: z.array(z.string()).optional(),
  channel: ChannelTypeSchema.nullable(),
  usedFallback: z.boolean().optional(),
});
export type TranslateMovementResponse = z.infer<typeof TranslateMovementResponseSchema>;

export const DatajudSyncResultSchema = z.object({
  ok: z.boolean(),
  court: z.string().nullable(),
  datajudAlias: z.string().nullable(),
  lastMovementText: z.string().nullable(),
  lastMovementAt: z.string().nullable(),
  totalMovementsFound: z.number().int().nonnegative(),
  message: z.string(),
});
export type DatajudSyncResult = z.infer<typeof DatajudSyncResultSchema>;
