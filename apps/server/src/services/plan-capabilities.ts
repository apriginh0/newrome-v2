import type { PlanCapabilities, PlanTier } from "@newrome/shared";

const TIER_MAP: Record<PlanTier, PlanCapabilities> = {
  self_hosted: {
    tier: "self_hosted",
    maxClients: null,
    maxGuidelines: null,
    maxTemplates: null,
    allowAutonomousModes: true,
    allowBatchDispatch: true,
    allowRemoteEmailTrigger: true,
    allowCsvImportExport: true,
  },
  free: {
    tier: "free",
    maxClients: 50,
    maxGuidelines: 25,
    maxTemplates: 5,
    allowAutonomousModes: false,
    allowBatchDispatch: false,
    allowRemoteEmailTrigger: false,
    allowCsvImportExport: true,
  },
  pro: {
    tier: "pro",
    maxClients: null,
    maxGuidelines: null,
    maxTemplates: null,
    allowAutonomousModes: true,
    allowBatchDispatch: true,
    allowRemoteEmailTrigger: true,
    allowCsvImportExport: true,
  },
};

export function resolvePlanCapabilities(override?: PlanTier): PlanCapabilities {
  const raw = override ?? process.env["NEWROME_PLAN_TIER"]?.trim().toLowerCase();
  if (raw === "free") return { ...TIER_MAP.free };
  if (raw === "pro") return { ...TIER_MAP.pro };
  return { ...TIER_MAP.self_hosted };
}
