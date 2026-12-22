import { z } from "zod";

export const APP_VERSION = "2.0.0-alpha";

export const AIDecisionActionSchema = z.enum(["reply", "draft", "ignore", "escalate"]);

export const AIDecisionSchema = z.object({
  action: AIDecisionActionSchema,
  confidence: z.number().min(0).max(1),
  matchedGuidelineIds: z.array(z.string()).default([]),
  replyText: z.string().nullable().default(null),
  reason: z.string().min(1),
});

export type AIDecisionAction = z.infer<typeof AIDecisionActionSchema>;
export type AIDecision = z.infer<typeof AIDecisionSchema>;
