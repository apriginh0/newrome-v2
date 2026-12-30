import type { AIProviderType, CliToolId } from "@newrome/shared";

export interface AIPreset {
  id: string;
  label: string;
  provider: AIProviderType;
  model: string;
  baseUrl: string;
  cliTool?: CliToolId;
  suggestedModels: string[];
}

export interface EmailPreset {
  id: string;
  label: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  hintKey: string;
}

export const AI_PRESETS: readonly AIPreset[] = [
  {
    id: "openai",
    label: "OpenAI",
    provider: "openai",
    model: "gpt-4o-mini",
    baseUrl: "",
    suggestedModels: ["gpt-4o-mini", "gpt-4.1-mini", "gpt-4.1-nano", "gpt-4o"],
  },
  {
    id: "google",
    label: "Google Gemini",
    provider: "google",
    model: "gemini-2.5-flash",
    baseUrl: "",
    suggestedModels: ["gemini-2.5-flash", "gemini-2.5-pro", "gemini-2.0-flash"],
  },
  {
    id: "anthropic",
    label: "Anthropic Claude",
    provider: "anthropic",
    model: "claude-sonnet-4-0",
    baseUrl: "",
    suggestedModels: ["claude-sonnet-4-0", "claude-3-7-sonnet-latest", "claude-3-5-haiku-latest"],
  },
  {
    id: "groq",
    label: "Groq",
    provider: "openai-compatible",
    model: "llama-3.3-70b-versatile",
    baseUrl: "https://api.groq.com/openai/v1",
    suggestedModels: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  },
  {
    id: "openrouter",
    label: "OpenRouter",
    provider: "openai-compatible",
    model: "openai/gpt-4o-mini",
    baseUrl: "https://openrouter.ai/api/v1",
    suggestedModels: ["openai/gpt-4o-mini", "google/gemini-2.5-flash", "anthropic/claude-sonnet-4"],
  },
  {
    id: "ollama",
    label: "Ollama (Local)",
    provider: "ollama",
    model: "newrome-juridico:8b",
    baseUrl: "http://127.0.0.1:11434",
    suggestedModels: ["newrome-juridico:8b", "qwen3:8b", "llama3.2", "qwen2.5:7b"],
  },
  {
    id: "cli-antigravity",
    label: "Antigravity (Assinatura CLI)",
    provider: "cli",
    cliTool: "antigravity",
    model: "default",
    baseUrl: "",
    suggestedModels: ["default", "Gemini 4 Hydrogen (Medium)", "Gemini 4 Neon (High)"],
  },
  {
    id: "cli-claude",
    label: "Claude (Assinatura CLI)",
    provider: "cli",
    cliTool: "claude",
    model: "default",
    baseUrl: "",
    suggestedModels: ["default", "sonnet", "haiku", "opus"],
  },
  {
    id: "cli-codex",
    label: "ChatGPT / Codex (CLI)",
    provider: "cli",
    cliTool: "codex",
    model: "default",
    baseUrl: "",
    suggestedModels: ["default", "gpt-5", "o4-mini"],
  },
];

export const EMAIL_PRESETS: readonly EmailPreset[] = [
  {
    id: "gmail",
    label: "Gmail",
    imapHost: "imap.gmail.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.gmail.com",
    smtpPort: 465,
    smtpSecure: true,
    hintKey: "settings.emailPresets.gmailHint",
  },
  {
    id: "outlook",
    label: "Outlook / 365",
    imapHost: "outlook.office365.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.office365.com",
    smtpPort: 587,
    smtpSecure: false,
    hintKey: "settings.emailPresets.outlookHint",
  },
  {
    id: "zoho",
    label: "Zoho Mail",
    imapHost: "imap.zoho.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.zoho.com",
    smtpPort: 465,
    smtpSecure: true,
    hintKey: "settings.emailPresets.zohoHint",
  },
  {
    id: "icloud",
    label: "iCloud Mail",
    imapHost: "imap.mail.me.com",
    imapPort: 993,
    imapSecure: true,
    smtpHost: "smtp.mail.me.com",
    smtpPort: 587,
    smtpSecure: false,
    hintKey: "settings.emailPresets.icloudHint",
  },
];

export function getSuggestedModelsForProvider(provider: AIProviderType, baseUrl: string): string[] {
  const lowerUrl = baseUrl.toLowerCase();
  if (provider === "openai-compatible") {
    if (lowerUrl.includes("groq")) {
      return AI_PRESETS.find((p) => p.id === "groq")?.suggestedModels ?? [];
    }
    if (lowerUrl.includes("openrouter")) {
      return AI_PRESETS.find((p) => p.id === "openrouter")?.suggestedModels ?? [];
    }
  }
  return AI_PRESETS.find((p) => p.provider === provider)?.suggestedModels ?? [];
}
