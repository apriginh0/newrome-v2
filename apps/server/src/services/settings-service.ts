import type { AppSettings, UpdateSettings } from "@newrome/shared";
import { validateAiBaseUrl } from "../ai/provider-factory.js";
import type { DatabaseDriver } from "../db/driver.js";
import type { SecretStore } from "../security/secret-store.js";

const SETTINGS_KEY = "app_settings";

export const SECRET_NAMES = {
  aiApiKey: "ai_api_key",
  emailPassword: "email_password",
  remoteTriggerPin: "email_remote_trigger_pin",
  datajudApiKey: "datajud_api_key",
  extensionClipToken: "extension_clip_token",
  telemetryIngestToken: "telemetry_ingest_token",
} as const;

type PersistedSettings = Omit<AppSettings, "ai" | "email" | "security" | "general"> & {
  ai: Omit<AppSettings["ai"], "hasApiKey">;
  email: Omit<AppSettings["email"], "hasPassword" | "hasRemoteTriggerPin">;
  security: {
    retentionDays: number;
    telemetryEnabled: boolean;
    telemetryUrl: string;
    lanAccessEnabled: boolean;
    sessionIdleMinutes: number;
    sessionDailyCutoffHour: number;
  };
  general: Omit<AppSettings["general"], "hasDatajudApiKey">;
};

export function createDefaultSettings(): PersistedSettings {
  const envMaxTokens = Number(process.env["NEWROME_AI_MAX_OUTPUT_TOKENS"]);
  const defaultMaxTokens =
    Number.isInteger(envMaxTokens) && envMaxTokens >= 128 && envMaxTokens <= 8192
      ? envMaxTokens
      : 1024;
  const envDailyLimit = Number(process.env["NEWROME_AI_DAILY_LIMIT_USD"]);
  const defaultDailyLimit =
    Number.isFinite(envDailyLimit) && envDailyLimit >= 0 && envDailyLimit <= 1000
      ? envDailyLimit
      : 5;

  return {
    ai: {
      provider: "openai",
      model: "gpt-4o-mini",
      baseUrl: "",
      cliTool: "antigravity",
      timeoutMs: 30000,
      maxReplyChars: 1200,
      maxOutputTokens: defaultMaxTokens,
      dailyCostLimitUsd: defaultDailyLimit,
      piiMaskingEnabled: true,
    },
    operation: {
      mode: "simulation",
      autoReplyMinConfidence: 0.85,
      copilotMinConfidence: 0.5,
      panicPaused: false,
      botDisclosureEnabled: true,
      botDisclosureText: "🤖 Assistente virtual do escritório:",
      businessHours: {
        enabled: false,
        timezone: "America/Sao_Paulo",
        days: {
          "0": { enabled: false, start: "09:00", end: "18:00" },
          "1": { enabled: true, start: "09:00", end: "18:00" },
          "2": { enabled: true, start: "09:00", end: "18:00" },
          "3": { enabled: true, start: "09:00", end: "18:00" },
          "4": { enabled: true, start: "09:00", end: "18:00" },
          "5": { enabled: true, start: "09:00", end: "18:00" },
          "6": { enabled: false, start: "09:00", end: "13:00" },
        },
        outsideBehavior: "copilot",
        outsideMessage:
          "Obrigado pela mensagem! No momento estamos fora do horário de atendimento e retornaremos em breve.",
      },
    },
    email: {
      enabled: false,
      address: "",
      imapHost: "imap.gmail.com",
      imapPort: 993,
      imapSecure: true,
      smtpHost: "smtp.gmail.com",
      smtpPort: 465,
      smtpSecure: true,
      pollIntervalSeconds: 60,
      contactFilterMode: "registered_only",
      blocklist: [],
      remoteTriggerEnabled: false,
    },
    whatsapp: {
      enabled: false,
      contactFilterMode: "registered_only",
      blocklist: [],
      ignoreGroups: true,
      ignoreBroadcasts: true,
      ignoreNewsletters: true,
      debounceMs: 4000,
      handoffPauseMinutes: 30,
      minDelayMs: 1200,
      maxDelayMs: 3500,
      sendComposing: true,
      maxMessagesPerMinute: 12,
      maxMessagesPerHour: 120,
      maxMessagesPerDay: 500,
      transcribeAudioEnabled: false,
      mobileApprovalEnabled: false,
      ownerPhone: "",
    },
    security: {
      retentionDays: 90,
      telemetryEnabled: true,
      telemetryUrl: "",
      lanAccessEnabled: false,
      sessionIdleMinutes: 30,
      sessionDailyCutoffHour: 4,
    },
    general: {
      language: "pt",
      theme: "system",
      defaultCountryCode: "BR",
      oabNumber: "",
      oabState: "",
    },
  };
}

export class SettingsService {
  constructor(
    private readonly db: DatabaseDriver,
    private readonly secretStore: SecretStore,
  ) {}

  private loadPersisted(): PersistedSettings {
    const defaults = createDefaultSettings();
    const row = this.db.get<{ value_json: string }>(
      "SELECT value_json FROM configs WHERE key = ?",
      SETTINGS_KEY,
    );
    if (!row) {
      return defaults;
    }
    const parsed = JSON.parse(row.value_json) as Partial<PersistedSettings>;
    const aiMerged = { ...defaults.ai, ...parsed.ai };
    if ((aiMerged.cliTool as string) === "gemini") {
      aiMerged.cliTool = "antigravity";
    }
    return {
      ai: aiMerged,
      operation: {
        ...defaults.operation,
        ...parsed.operation,
        businessHours: {
          ...defaults.operation.businessHours,
          ...parsed.operation?.businessHours,
          days: {
            ...defaults.operation.businessHours.days,
            ...parsed.operation?.businessHours?.days,
          },
        },
      },
      email: { ...defaults.email, ...parsed.email },
      whatsapp: { ...defaults.whatsapp, ...parsed.whatsapp },
      security: { ...defaults.security, ...parsed.security },
      general: { ...defaults.general, ...parsed.general },
    };
  }

  private savePersisted(settings: PersistedSettings): void {
    const now = new Date().toISOString();
    this.db.run(
      `INSERT INTO configs (key, value_json, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
      SETTINGS_KEY,
      JSON.stringify(settings),
      now,
    );
  }

  getSettings(): AppSettings {
    const persisted = this.loadPersisted();
    const backendInfo = this.secretStore.getBackendInfo();
    return {
      ai: {
        ...persisted.ai,
        hasApiKey: this.secretStore.has(SECRET_NAMES.aiApiKey),
      },
      operation: persisted.operation,
      email: {
        ...persisted.email,
        hasPassword: this.secretStore.has(SECRET_NAMES.emailPassword),
        hasRemoteTriggerPin: this.secretStore.has(SECRET_NAMES.remoteTriggerPin),
      },
      whatsapp: persisted.whatsapp,
      security: {
        retentionDays: persisted.security.retentionDays,
        telemetryEnabled: persisted.security.telemetryEnabled,
        telemetryUrl: persisted.security.telemetryUrl,
        hasTelemetryToken: this.secretStore.has(SECRET_NAMES.telemetryIngestToken),
        lanAccessEnabled: persisted.security.lanAccessEnabled,
        sessionIdleMinutes: persisted.security.sessionIdleMinutes,
        sessionDailyCutoffHour: persisted.security.sessionDailyCutoffHour,
        storageBackend: backendInfo.backend,
        storageSecure: backendInfo.secure,
        storageWarning: backendInfo.warning,
      },
      general: {
        ...persisted.general,
        hasDatajudApiKey: this.secretStore.has(SECRET_NAMES.datajudApiKey),
      },
    };
  }

  updateSettings(patch: UpdateSettings): AppSettings {
    const current = this.loadPersisted();

    if (patch.ai) {
      const { apiKey, ...restAi } = patch.ai;
      if (restAi.baseUrl !== undefined && restAi.baseUrl.trim() !== "") {
        validateAiBaseUrl(restAi.baseUrl);
      }
      current.ai = { ...current.ai, ...restAi };
      if (apiKey !== undefined) {
        this.secretStore.set(SECRET_NAMES.aiApiKey, apiKey.trim());
      }
    }

    if (patch.operation) {
      const { businessHours, ...restOp } = patch.operation;
      current.operation = {
        ...current.operation,
        ...restOp,
        businessHours: businessHours
          ? {
              ...current.operation.businessHours,
              ...businessHours,
              days: businessHours.days
                ? { ...current.operation.businessHours.days, ...businessHours.days }
                : current.operation.businessHours.days,
            }
          : current.operation.businessHours,
      };
    }

    if (patch.email) {
      const { password, remoteTriggerPin, ...restEmail } = patch.email;
      current.email = { ...current.email, ...restEmail };
      if (password !== undefined) {
        this.secretStore.set(SECRET_NAMES.emailPassword, password.replace(/\s+/g, ""));
      }
      if (remoteTriggerPin !== undefined) {
        this.secretStore.set(SECRET_NAMES.remoteTriggerPin, remoteTriggerPin.trim());
      }
    }

    if (patch.whatsapp) {
      current.whatsapp = { ...current.whatsapp, ...patch.whatsapp };
    }

    if (patch.security) {
      const { telemetryIngestToken, ...restSecurity } = patch.security;
      current.security = { ...current.security, ...restSecurity };
      if (telemetryIngestToken !== undefined) {
        this.secretStore.set(SECRET_NAMES.telemetryIngestToken, telemetryIngestToken.trim());
      }
    }

    if (patch.general) {
      const { datajudApiKey, ...restGeneral } = patch.general;
      current.general = { ...current.general, ...restGeneral };
      if (datajudApiKey !== undefined) {
        this.secretStore.set(SECRET_NAMES.datajudApiKey, datajudApiKey.trim());
      }
    }

    this.savePersisted(current);
    return this.getSettings();
  }

  setPanicPaused(paused: boolean): AppSettings {
    return this.updateSettings({ operation: { panicPaused: paused } });
  }

  getSecret(name: (typeof SECRET_NAMES)[keyof typeof SECRET_NAMES]): string | null {
    return this.secretStore.get(name);
  }
}
