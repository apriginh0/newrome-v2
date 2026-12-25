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

const BLOCKED_METADATA_HOSTS = new Set([
  "169.254.169.254",
  "100.100.100.200",
  "metadata.google.internal",
  "metadata",
]);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (host === "localhost" || host === "::1" || host === "0.0.0.0" || host.endsWith(".local")) {
    return true;
  }
  if (host.startsWith("fc") || host.startsWith("fd")) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!ipv4) return false;
  const a = Number(ipv4[1]);
  const b = Number(ipv4[2]);
  return (
    a === 127 ||
    a === 10 ||
    a === 0 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

/**
 * Validates custom AI base URLs against SSRF:
 * - Always allows only `http:` / `https:` and blocks cloud metadata & link-local IPs (`169.254.x.x`, `fe80::`).
 * - In hosted/VPS tiers (`NEWROME_PLAN_TIER !== "self_hosted"`), also blocks loopback/RFC1918
 *   private targets unless `NEWROME_ALLOW_LOCAL_AI_URL=true`.
 */
export function validateAiBaseUrl(
  rawUrl: string | null | undefined,
  env: NodeJS.ProcessEnv = process.env,
): string | undefined {
  const trimmed = rawUrl?.trim();
  if (!trimmed) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid AI base URL: "${trimmed}" (expected http:// or https:// URL)`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Unsupported AI base URL protocol: "${parsed.protocol}"`);
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (BLOCKED_METADATA_HOSTS.has(host) || host.startsWith("169.254.") || host.startsWith("fe80:")) {
    throw new Error(`Blocked link-local or cloud metadata host in AI base URL: "${host}"`);
  }

  const tier = (env["NEWROME_PLAN_TIER"] ?? "self_hosted").trim().toLowerCase();
  const allowLocal = env["NEWROME_ALLOW_LOCAL_AI_URL"]?.trim().toLowerCase() === "true";
  if (tier !== "self_hosted" && !allowLocal && isPrivateOrLoopbackHost(host)) {
    throw new Error(
      `Private/loopback AI base URL "${host}" is disabled in hosted mode (set NEWROME_ALLOW_LOCAL_AI_URL=true to allow)`,
    );
  }

  return trimmed;
}

export type ModelFactory = (config: ProviderConfig) => LanguageModel;

export const defaultModelFactory: ModelFactory = (config) => {
  const apiKey = config.apiKey ?? undefined;
  const baseUrl = validateAiBaseUrl(config.baseUrl);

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
