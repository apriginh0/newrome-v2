import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  AIProviderType,
  AppSettings,
  ContactFilterMode,
  EncryptedBackupEnvelope,
  OperationMode,
  OutsideHoursBehavior,
} from "@newrome/shared";
import type { ApiClient } from "../lib/api";

export function SettingsPage({
  api,
  onSettingsChanged,
}: {
  api: ApiClient;
  onSettingsChanged: (settings: AppSettings) => void;
}) {
  const { t, i18n } = useTranslation();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [remotePin, setRemotePin] = useState("");
  const [backupPassword, setBackupPassword] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    void api.getSettings().then(setSettings);
  }, [api]);

  if (!settings) {
    return <p className="text-sm text-slate-500">{t("common.loading")}</p>;
  }

  const handleSave = async () => {
    setFeedback(null);
    const updated = await api.updateSettings({
      ai: {
        provider: settings.ai.provider,
        model: settings.ai.model,
        baseUrl: settings.ai.baseUrl,
        piiMaskingEnabled: settings.ai.piiMaskingEnabled,
        ...(apiKey ? { apiKey } : {}),
      },
      operation: {
        mode: settings.operation.mode,
        autoReplyMinConfidence: settings.operation.autoReplyMinConfidence,
        copilotMinConfidence: settings.operation.copilotMinConfidence,
        businessHours: settings.operation.businessHours,
      },
      email: {
        address: settings.email.address,
        imapHost: settings.email.imapHost,
        smtpHost: settings.email.smtpHost,
        contactFilterMode: settings.email.contactFilterMode,
        remoteTriggerEnabled: settings.email.remoteTriggerEnabled,
        ...(emailPassword ? { password: emailPassword } : {}),
        ...(remotePin ? { remoteTriggerPin: remotePin } : {}),
      },
      whatsapp: {
        ignoreGroups: settings.whatsapp.ignoreGroups,
        ignoreBroadcasts: settings.whatsapp.ignoreBroadcasts,
        debounceMs: settings.whatsapp.debounceMs,
        handoffPauseMinutes: settings.whatsapp.handoffPauseMinutes,
        maxMessagesPerMinute: settings.whatsapp.maxMessagesPerMinute,
        transcribeAudioEnabled: settings.whatsapp.transcribeAudioEnabled,
        mobileApprovalEnabled: settings.whatsapp.mobileApprovalEnabled,
        ownerPhone: settings.whatsapp.ownerPhone,
      },
      security: { retentionDays: settings.security.retentionDays },
      general: settings.general,
    });
    setSettings(updated);
    setApiKey("");
    setEmailPassword("");
    setRemotePin("");
    await i18n.changeLanguage(updated.general.language);
    onSettingsChanged(updated);
    setFeedback(t("settings.saved"));
  };

  const handleExportBackup = async () => {
    if (backupPassword.length < 8) {
      setFeedback("Backup password must have at least 8 characters.");
      return;
    }
    const envelope = await api.exportBackup(backupPassword, false);
    const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `newrome-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setBackupPassword("");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t("settings.title")}</h1>
        <button
          type="button"
          onClick={() => void handleSave()}
          className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
        >
          {t("common.save")}
        </button>
      </div>

      {feedback && (
        <p className="rounded-lg bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200">
          {feedback}
        </p>
      )}

      {/* AI Section */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.aiSection")}</h2>
        <div className="flex items-start gap-2 rounded-lg bg-blue-50 p-3 text-xs text-blue-900 dark:bg-blue-950/40 dark:text-blue-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t("security.lgpdNotice")}</span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.provider")}</span>
            <select
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              value={settings.ai.provider}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  ai: { ...settings.ai, provider: e.target.value as AIProviderType },
                })
              }
            >
              <option value="openai">OpenAI</option>
              <option value="google">Google Gemini</option>
              <option value="anthropic">Anthropic Claude</option>
              <option value="openai-compatible">OpenAI-compatible (Groq/OpenRouter)</option>
              <option value="ollama">Ollama / Local</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.model")}</span>
            <input
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.ai.model}
              onChange={(e) =>
                setSettings({ ...settings, ai: { ...settings.ai, model: e.target.value } })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.baseUrl")}</span>
            <input
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.ai.baseUrl}
              onChange={(e) =>
                setSettings({ ...settings, ai: { ...settings.ai, baseUrl: e.target.value } })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>
              {t("settings.apiKey")}{" "}
              {settings.ai.hasApiKey && (
                <em className="text-emerald-600">({t("settings.keySaved")})</em>
              )}
            </span>
            <input
              type="password"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
            />
          </label>
        </div>

        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.ai.piiMaskingEnabled}
            onChange={(e) =>
              setSettings({
                ...settings,
                ai: { ...settings.ai, piiMaskingEnabled: e.target.checked },
              })
            }
          />
          {t("settings.piiMasking")}
        </label>

        <div>
          <button
            type="button"
            onClick={() => void api.testAI().then((r) => setFeedback(r.message))}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            {t("settings.testAi")}
          </button>
        </div>
      </section>

      {/* Operation */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.operationSection")}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.mode")}</span>
            <select
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              value={settings.operation.mode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  operation: { ...settings.operation, mode: e.target.value as OperationMode },
                })
              }
            >
              <option value="simulation">simulation</option>
              <option value="copilot">copilot</option>
              <option value="hybrid">hybrid</option>
              <option value="autonomous">autonomous</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.autoThreshold")}</span>
            <input
              type="number"
              step="0.05"
              min="0"
              max="1"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.operation.autoReplyMinConfidence}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  operation: {
                    ...settings.operation,
                    autoReplyMinConfidence: Number(e.target.value),
                  },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.copilotThreshold")}</span>
            <input
              type="number"
              step="0.05"
              min="0"
              max="1"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.operation.copilotMinConfidence}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  operation: {
                    ...settings.operation,
                    copilotMinConfidence: Number(e.target.value),
                  },
                })
              }
            />
          </label>
        </div>
        <label className="inline-flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.operation.businessHours.enabled}
            onChange={(e) =>
              setSettings({
                ...settings,
                operation: {
                  ...settings.operation,
                  businessHours: { ...settings.operation.businessHours, enabled: e.target.checked },
                },
              })
            }
          />
          {t("settings.businessHoursEnabled")}
        </label>
        <label className="block max-w-xs space-y-1 text-sm">
          <span>{t("settings.outsideBehavior")}</span>
          <select
            className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
            value={settings.operation.businessHours.outsideBehavior}
            onChange={(e) =>
              setSettings({
                ...settings,
                operation: {
                  ...settings.operation,
                  businessHours: {
                    ...settings.operation.businessHours,
                    outsideBehavior: e.target.value as OutsideHoursBehavior,
                  },
                },
              })
            }
          >
            <option value="copilot">copilot</option>
            <option value="ignore">ignore</option>
            <option value="auto_reply_message">auto_reply_message</option>
          </select>
        </label>
      </section>

      {/* Email */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.emailSection")}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.emailAddress")}</span>
            <input
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.email.address}
              onChange={(e) =>
                setSettings({ ...settings, email: { ...settings.email, address: e.target.value } })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>
              {t("settings.emailPassword")}{" "}
              {settings.email.hasPassword && (
                <em className="text-emerald-600">({t("settings.keySaved")})</em>
              )}
            </span>
            <input
              type="password"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.imapHost")}</span>
            <input
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.email.imapHost}
              onChange={(e) =>
                setSettings({ ...settings, email: { ...settings.email, imapHost: e.target.value } })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.smtpHost")}</span>
            <input
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.email.smtpHost}
              onChange={(e) =>
                setSettings({ ...settings, email: { ...settings.email, smtpHost: e.target.value } })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.contactFilter")}</span>
            <select
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              value={settings.email.contactFilterMode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  email: {
                    ...settings.email,
                    contactFilterMode: e.target.value as ContactFilterMode,
                  },
                })
              }
            >
              <option value="registered_only">registered_only</option>
              <option value="all">all</option>
              <option value="blocklist">blocklist</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>
              {t("settings.remoteTriggerPin")}{" "}
              {settings.email.hasRemoteTriggerPin && (
                <em className="text-emerald-600">({t("settings.keySaved")})</em>
              )}
            </span>
            <input
              type="password"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={remotePin}
              onChange={(e) => setRemotePin(e.target.value)}
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-4">
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={settings.email.remoteTriggerEnabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  email: { ...settings.email, remoteTriggerEnabled: e.target.checked },
                })
              }
            />
            {t("settings.remoteTriggerEnabled")}
          </label>
          <button
            type="button"
            onClick={() => void api.testEmail().then((r) => setFeedback(r.message))}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            {t("settings.testEmail")}
          </button>
        </div>
      </section>

      {/* WhatsApp */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.whatsappSection")}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.debounceMs")}</span>
            <input
              type="number"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.whatsapp.debounceMs}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, debounceMs: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.handoffMinutes")}</span>
            <input
              type="number"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.whatsapp.handoffPauseMinutes}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, handoffPauseMinutes: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.maxPerMinute")}</span>
            <input
              type="number"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.whatsapp.maxMessagesPerMinute}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, maxMessagesPerMinute: Number(e.target.value) },
                })
              }
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-4 text-sm">
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.whatsapp.ignoreGroups}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, ignoreGroups: e.target.checked },
                })
              }
            />
            {t("settings.ignoreGroups")}
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.whatsapp.transcribeAudioEnabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, transcribeAudioEnabled: e.target.checked },
                })
              }
            />
            {t("settings.transcribeAudio")}
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.whatsapp.mobileApprovalEnabled}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, mobileApprovalEnabled: e.target.checked },
                })
              }
            />
            {t("settings.mobileApproval")}
          </label>
        </div>
        <label className="block max-w-xs space-y-1 text-sm">
          <span>{t("settings.ownerPhone")}</span>
          <input
            className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
            placeholder="5511999998888"
            value={settings.whatsapp.ownerPhone}
            onChange={(e) =>
              setSettings({
                ...settings,
                whatsapp: { ...settings.whatsapp, ownerPhone: e.target.value },
              })
            }
          />
        </label>
      </section>

      {/* Security, Language & Theme */}
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.securitySection")}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.language")}</span>
            <select
              aria-label={t("settings.language")}
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              value={settings.general.language}
              onChange={(e) => {
                const lang = e.target.value as "pt" | "en";
                setSettings({ ...settings, general: { ...settings.general, language: lang } });
                void i18n.changeLanguage(lang);
              }}
            >
              <option value="pt">Português</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.theme")}</span>
            <select
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              value={settings.general.theme}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  general: {
                    ...settings.general,
                    theme: e.target.value as "light" | "dark" | "system",
                  },
                })
              }
            >
              <option value="system">System</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.retentionDays")}</span>
            <input
              type="number"
              className="w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.security.retentionDays}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  security: { ...settings.security, retentionDays: Number(e.target.value) },
                })
              }
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="password"
            placeholder={t("settings.backupPassword")}
            className="rounded-lg border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
            value={backupPassword}
            onChange={(e) => setBackupPassword(e.target.value)}
          />
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            {t("settings.exportBackup")}
          </button>
          <label className="cursor-pointer rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700">
            {t("settings.importBackup")}
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file || !backupPassword) {
                  setFeedback("Provide the backup password before importing.");
                  return;
                }
                void file
                  .text()
                  .then((text) =>
                    api.importBackup(backupPassword, JSON.parse(text) as EncryptedBackupEnvelope),
                  )
                  .then((res) =>
                    setFeedback(
                      `Imported ${res.clients} clients, ${res.guidelines} guidelines, ${res.templates} templates.`,
                    ),
                  )
                  .catch((err: unknown) =>
                    setFeedback(err instanceof Error ? err.message : String(err)),
                  );
                e.target.value = "";
              }}
            />
          </label>
          <button
            type="button"
            onClick={() =>
              void api
                .runRetention()
                .then((r) => setFeedback(`Cleaned ${r.deletedMessages} messages.`))
            }
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-slate-700"
          >
            {t("settings.runRetention")}
          </button>
        </div>
      </section>
    </div>
  );
}
