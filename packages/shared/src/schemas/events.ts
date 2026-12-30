import { z } from "zod";
import { AIAuditLogSchema, OllamaInstallProgressSchema } from "./ai.js";
import {
  ChannelTypeSchema,
  MessageSchema,
  PendingDraftSchema,
  TemplateDispatchLogSchema,
} from "./entities.js";

export const ChannelStatusSchema = z.enum([
  "stopped",
  "starting",
  "qr_required",
  "connected",
  "reconnecting",
  "error",
]);
export type ChannelStatus = z.infer<typeof ChannelStatusSchema>;

export const ChannelStateSchema = z.object({
  channel: ChannelTypeSchema,
  status: ChannelStatusSchema,
  lastError: z.string().nullable(),
  qrDataUrl: z.string().nullable().optional(),
  connectedAt: z.string().nullable(),
  updatedAt: z.string(),
});
export type ChannelState = z.infer<typeof ChannelStateSchema>;

export const WsEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("channel:status"),
    payload: ChannelStateSchema,
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("whatsapp:qr"),
    payload: z.object({ dataUrl: z.string().nullable() }),
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("message:received"),
    payload: MessageSchema,
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("message:updated"),
    payload: MessageSchema,
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("draft:created"),
    payload: PendingDraftSchema,
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("draft:updated"),
    payload: PendingDraftSchema,
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("audit:logged"),
    payload: AIAuditLogSchema,
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("dispatch:completed"),
    payload: TemplateDispatchLogSchema,
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("panic:changed"),
    payload: z.object({ paused: z.boolean() }),
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("security:warning"),
    payload: z.object({ code: z.string(), message: z.string() }),
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("ollama:progress"),
    payload: OllamaInstallProgressSchema,
    timestamp: z.string(),
  }),
  z.object({
    type: z.literal("error"),
    payload: z.object({ scope: z.string(), message: z.string() }),
    timestamp: z.string(),
  }),
]);
export type WsEvent = z.infer<typeof WsEventSchema>;
