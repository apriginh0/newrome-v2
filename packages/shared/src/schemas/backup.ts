import { z } from "zod";

export const EncryptedBackupEnvelopeSchema = z.object({
  format: z.literal("newrome-backup"),
  version: z.literal(1),
  createdAt: z.string(),
  kdf: z.literal("scrypt"),
  cipher: z.literal("aes-256-gcm"),
  saltB64: z.string().min(1),
  ivB64: z.string().min(1),
  authTagB64: z.string().min(1),
  ciphertextB64: z.string().min(1),
  embeddedBlobsCount: z.number().int().nonnegative().optional(),
  skippedLargeBlobsCount: z.number().int().nonnegative().optional(),
});
export type EncryptedBackupEnvelope = z.infer<typeof EncryptedBackupEnvelopeSchema>;

export const BackupExportRequestSchema = z.object({
  password: z.string().min(8).max(200),
  includeSecrets: z.boolean().optional(),
  includeHistory: z.boolean().optional(),
});
export type BackupExportRequest = z.infer<typeof BackupExportRequestSchema>;

export const BackupImportRequestSchema = z.object({
  password: z.string().min(1).max(200),
  envelope: EncryptedBackupEnvelopeSchema,
});
export type BackupImportRequest = z.infer<typeof BackupImportRequestSchema>;

export const RetentionRunResultSchema = z.object({
  deletedMessages: z.number().int().nonnegative(),
  deletedConversations: z.number().int().nonnegative(),
  deletedAuditLogs: z.number().int().nonnegative(),
  deletedDedupEntries: z.number().int().nonnegative(),
  cutoffIso: z.string(),
});
export type RetentionRunResult = z.infer<typeof RetentionRunResultSchema>;
