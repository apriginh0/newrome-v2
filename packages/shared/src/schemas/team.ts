import { z } from "zod";

export const PermissionLevelSchema = z.enum(["level_1", "level_2", "level_3", "level_4"]);
export type PermissionLevel = z.infer<typeof PermissionLevelSchema>;

export const PERMISSION_RANK: Record<PermissionLevel, number> = {
  level_1: 1,
  level_2: 2,
  level_3: 3,
  level_4: 4,
};

export function hasPermissionLevel(current: PermissionLevel, required: PermissionLevel): boolean {
  return PERMISSION_RANK[current] >= PERMISSION_RANK[required];
}

export const TeamUserSchema = z.object({
  id: z.string(),
  username: z.string().min(3).max(40),
  displayName: z.string().min(1).max(100),
  roleLabel: z.string().max(60),
  permissionLevel: PermissionLevelSchema,
  active: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type TeamUser = z.infer<typeof TeamUserSchema>;

export const CreateTeamUserSchema = z.object({
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3)
    .max(40)
    .regex(/^[a-z0-9._-]+$/, "Username must use only letters, numbers, dot, underscore or hyphen"),
  displayName: z.string().trim().min(1).max(100),
  roleLabel: z.string().trim().max(60).optional(),
  permissionLevel: PermissionLevelSchema,
  password: z.string().min(6).max(128),
});
export type CreateTeamUser = z.infer<typeof CreateTeamUserSchema>;

export const UpdateTeamUserSchema = z
  .object({
    displayName: z.string().trim().min(1).max(100).optional(),
    roleLabel: z.string().trim().max(60).optional(),
    permissionLevel: PermissionLevelSchema.optional(),
    password: z.string().min(6).max(128).optional(),
    active: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
  });
export type UpdateTeamUser = z.infer<typeof UpdateTeamUserSchema>;

export const LoginRequestSchema = z.object({
  username: z.string().trim().min(1).max(60),
  password: z.string().min(1).max(128),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const LoginResponseSchema = z.object({
  token: z.string(),
  expiresAt: z.string(),
  user: TeamUserSchema,
});
export type LoginResponse = z.infer<typeof LoginResponseSchema>;

export const AuthBootstrapStatusSchema = z.object({
  teamMode: z.boolean(),
  lanAccessEnabled: z.boolean().optional(),
});
export type AuthBootstrapStatus = z.infer<typeof AuthBootstrapStatusSchema>;

export const NetworkStatusSchema = z.object({
  lanAccessEnabled: z.boolean(),
  lanUrls: z.array(z.string()),
  port: z.number().int().positive(),
});
export type NetworkStatus = z.infer<typeof NetworkStatusSchema>;

export const ClientErrorReportSchema = z.object({
  message: z.string().trim().min(1).max(500),
  stack: z.string().max(2000).optional(),
  scope: z.string().trim().max(64).optional(),
  route: z.string().trim().max(120).optional(),
});
export type ClientErrorReport = z.infer<typeof ClientErrorReportSchema>;
