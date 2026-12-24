import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";
import type { AIProviderType, CliToolId } from "@newrome/shared";

export interface ProviderConfig {
  provider: AIProviderType;
  model: string;
  apiKey?: string | null;
  baseUrl?: string | null;
  cliTool?: CliToolId | null;
}

export type ModelFactory = (config: ProviderConfig) => LanguageModel;

export const defaultModelFactory: ModelFactory = (config) => {
  const apiKey = config.apiKey ?? undefined;
  const baseUrl = config.baseUrl?.trim() || undefined;

  switch (config.provider) {
    case "openai": {
      if (!apiKey) throw new Error("OpenAI API key is required");
      return createOpenAI({ apiKey, baseURL: baseUrl })(config.model);
    }
    case "google": {
      if (!apiKey) throw new Error("Google Gemini API key is required");
      return createGoogleGenerativeAI({ apiKey, baseURL: baseUrl })(config.model);
    }
    case "anthropic": {
      if (!apiKey) throw new Error("Anthropic API key is required");
      return createAnthropic({ apiKey, baseURL: baseUrl })(config.model);
    }
    case "openai-compatible": {
      if (!baseUrl) throw new Error("Base URL is required for OpenAI-compatible provider");
      if (!apiKey) throw new Error("API key is required for OpenAI-compatible provider");
      return createOpenAICompatible({
        name: "openai-compatible",
        baseURL: baseUrl,
        apiKey,
      })(config.model);
    }
    case "ollama": {
      const ollamaBaseUrl = baseUrl ?? "http://127.0.0.1:11434/v1";
      return createOpenAICompatible({
        name: "ollama",
        baseURL: ollamaBaseUrl,
        apiKey: apiKey ?? "ollama",
      })(config.model);
    }
    case "cli": {
      throw new Error("CLI subscription provider is executed directly via cli-provider");
    }
  }
};
