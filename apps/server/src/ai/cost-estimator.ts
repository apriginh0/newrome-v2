import type { AIProviderType } from "@newrome/shared";

interface ModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

const MODEL_PRICING: Record<string, ModelPricing> = {
  "gpt-4o-mini": { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  "gpt-4.1-mini": { inputPerMillionUsd: 0.4, outputPerMillionUsd: 1.6 },
  "gpt-4.1-nano": { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  "gpt-4o": { inputPerMillionUsd: 2.5, outputPerMillionUsd: 10 },
  "gemini-2.5-flash": { inputPerMillionUsd: 0.15, outputPerMillionUsd: 0.6 },
  "gemini-2.5-pro": { inputPerMillionUsd: 1.25, outputPerMillionUsd: 10 },
  "gemini-2.0-flash": { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.4 },
  "claude-3-5-haiku": { inputPerMillionUsd: 0.8, outputPerMillionUsd: 4 },
  "claude-3-7-sonnet": { inputPerMillionUsd: 3, outputPerMillionUsd: 15 },
  "claude-sonnet-4": { inputPerMillionUsd: 3, outputPerMillionUsd: 15 },
  "claude-haiku-4": { inputPerMillionUsd: 0.8, outputPerMillionUsd: 4 },
};

export function estimateCostUsd(
  provider: AIProviderType,
  model: string,
  inputTokens: number,
  outputTokens: number,
): number {
  if (provider === "ollama" || provider === "cli") {
    return 0;
  }
  const lowerModel = model.toLowerCase();
  let pricing = MODEL_PRICING[lowerModel];
  if (!pricing) {
    const prefixMatch = Object.entries(MODEL_PRICING).find(([key]) => lowerModel.startsWith(key));
    // P1 #12: Conservative fallback for unknown paid models so dailyCostLimitUsd never grossly underestimates
    pricing = prefixMatch?.[1] ?? { inputPerMillionUsd: 3, outputPerMillionUsd: 15 };
  }

  const inputCost = (Math.max(0, inputTokens) / 1_000_000) * pricing.inputPerMillionUsd;
  const outputCost = (Math.max(0, outputTokens) / 1_000_000) * pricing.outputPerMillionUsd;
  return Number((inputCost + outputCost).toFixed(8));
}
