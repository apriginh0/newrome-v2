import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Download, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  AIProviderType,
  AppSettings,
  ContactFilterMode,
  EncryptedBackupEnvelope,
  OperationMode,
  OutsideHoursBehavior,
} from "@newrome/shared";
import { CardSkeleton } from "../components/Skeleton";
import { useToast } from "../components/ToastProvider";
import type { ApiClient, DiagnosticLogEntry } from "../lib/api";

const DAY_KEYS = ["1", "2", "3", "4", "5", "6", "0"] as const;

function parseBlocklistText(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function SettingsPage({
  api,
  onSettingsChanged,
}: {
  api: ApiClient;
  onSettingsChanged: (settings: AppSettings) => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [remotePin, setRemotePin] = useState("");
  const [backupPassword, setBackupPassword] = useState("");
  const [emailBlocklistText, setEmailBlocklistText] = useState("");
  const [waBlocklistText, setWaBlocklistText] = useState("");
  const [saving, setSaving] = useState(false);
  const [diagLogs, setDiagLogs] = useState<DiagnosticLogEntry[]>([]);
  const [loadingDiag, setLoadingDiag] = useState(false);

  const loadDiagnosticLogs = useCallback(async () => {
    setLoadingDiag(true);
    try {
      const res = await api.getDiagnosticLogs(50);
      setDiagLogs(Array.isArray(res.entries) ? res.entries : []);
    } catch {
      setDiagLogs([]);
    } finally {
      setLoadingDiag(false);
    }
  }, [api]);

  useEffect(() => {
    void api.getSettings().then((loaded) => {
      setSettings(loaded);
      setEmailBlocklistText(loaded.email.blocklist.join("\n"));
      setWaBlocklistText(loaded.whatsapp.blocklist.join("\n"));
    });
    void loadDiagnosticLogs();
  }, [api, loadDiagnosticLogs]);

  if (!settings) {
    return (
      <div className="space-y-4">
        <CardSkeleton rows={4} />
        <CardSkeleton rows={3} />
      </div>
    );
  }

  const updateDaySchedule = (
    dayKey: string,
    patch: Partial<{ enabled: boolean; start: string; end: string }>,
  ) => {
    const current = settings.operation.businessHours.days[dayKey] ?? {
      enabled: false,
      start: "09:00",
      end: "18:00",
    };
    setSettings({
      ...settings,
      operation: {
        ...settings.operation,
        businessHours: {
          ...settings.operation.businessHours,
          days: {
            ...settings.operation.businessHours.days,
            [dayKey]: { ...current, ...patch },
          },
        },
      },
    });
  };

  const handleSave = async () => {
    setSaving(true);
    try {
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
          imapPort: settings.email.imapPort,
          imapSecure: settings.email.imapSecure,
          smtpHost: settings.email.smtpHost,
          smtpPort: settings.email.smtpPort,
          smtpSecure: settings.email.smtpSecure,
          pollIntervalSeconds: settings.email.pollIntervalSeconds,
          contactFilterMode: settings.email.contactFilterMode,
          blocklist: parseBlocklistText(emailBlocklistText),
          remoteTriggerEnabled: settings.email.remoteTriggerEnabled,
          ...(emailPassword ? { password: emailPassword } : {}),
          ...(remotePin ? { remoteTriggerPin: remotePin } : {}),
        },
        whatsapp: {
          contactFilterMode: settings.whatsapp.contactFilterMode,
          blocklist: parseBlocklistText(waBlocklistText),
          ignoreGroups: settings.whatsapp.ignoreGroups,
          ignoreBroadcasts: settings.whatsapp.ignoreBroadcasts,
          ignoreNewsletters: settings.whatsapp.ignoreNewsletters,
          debounceMs: settings.whatsapp.debounceMs,
          handoffPauseMinutes: settings.whatsapp.handoffPauseMinutes,
          minDelayMs: settings.whatsapp.minDelayMs,
          maxDelayMs: settings.whatsapp.maxDelayMs,
          sendComposing: settings.whatsapp.sendComposing,
          maxMessagesPerMinute: settings.whatsapp.maxMessagesPerMinute,
          maxMessagesPerHour: settings.whatsapp.maxMessagesPerHour,
          transcribeAudioEnabled: settings.whatsapp.transcribeAudioEnabled,
          mobileApprovalEnabled: settings.whatsapp.mobileApprovalEnabled,
          ownerPhone: settings.whatsapp.ownerPhone,
        },
        security: { retentionDays: settings.security.retentionDays },
        general: {
          ...settings.general,
          defaultCountryCode: settings.general.defaultCountryCode.toUpperCase().slice(0, 2),
        },
      });
      setSettings(updated);
      setEmailBlocklistText(updated.email.blocklist.join("\n"));
      setWaBlocklistText(updated.whatsapp.blocklist.join("\n"));
      setApiKey("");
      setEmailPassword("");
      setRemotePin("");
      await i18n.changeLanguage(updated.general.language);
      onSettingsChanged(updated);
      toast.success(t("settings.saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleExportBackup = async () => {
    if (backupPassword.length < 8) {
      toast.warning(t("settings.backupPasswordShort"));
      return;
    }
    try {
      const envelope = await api.exportBackup(backupPassword, false);
      const blob = new Blob([JSON.stringify(envelope, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `newrome-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setBackupPassword("");
      toast.success(t("settings.backupExported"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportDiagnostics = async () => {
    try {
      const bundle = await api.getDiagnosticBundle();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `newrome-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t("settings.diagnosticsExported"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{t("settings.title")}</h1>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="rounded-xl bg-brand-600 px-5 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {t("common.save")}
        </button>
      </div>

      {/* AI Section */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.aiSection")}</h2>
        <div className="flex items-start gap-2 rounded-xl bg-brand-50 p-3 text-xs text-brand-900 dark:bg-brand-950/40 dark:text-brand-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t("security.lgpdNotice")}</span>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.provider")}</span>
            <select
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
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
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.ai.model}
              onChange={(e) =>
                setSettings({ ...settings, ai: { ...settings.ai, model: e.target.value } })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.baseUrl")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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
            onClick={() =>
              void api
                .testAI()
                .then((r) => (r.ok ? toast.success(r.message) : toast.error(r.message)))
                .catch((err: unknown) =>
                  toast.error(err instanceof Error ? err.message : String(err)),
                )
            }
            className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {t("settings.testAi")}
          </button>
        </div>
      </section>

      {/* Operation & Business Hours */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.operationSection")}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.mode")}</span>
            <select
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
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
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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

        <label className="inline-flex items-center gap-2 text-sm font-medium">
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

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.timezone")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.operation.businessHours.timezone}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  operation: {
                    ...settings.operation,
                    businessHours: {
                      ...settings.operation.businessHours,
                      timezone: e.target.value,
                    },
                  },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.outsideBehavior")}</span>
            <select
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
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
        </div>

        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {DAY_KEYS.map((dayKey) => {
            const sched = settings.operation.businessHours.days[dayKey] ?? {
              enabled: false,
              start: "09:00",
              end: "18:00",
            };
            return (
              <div
                key={dayKey}
                className="space-y-2 rounded-xl border border-slate-200 p-3 text-xs dark:border-slate-800"
              >
                <label className="flex items-center gap-2 font-medium">
                  <input
                    type="checkbox"
                    checked={sched.enabled}
                    onChange={(e) => updateDaySchedule(dayKey, { enabled: e.target.checked })}
                  />
                  {t(`settings.days.${dayKey}`)}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="time"
                    disabled={!sched.enabled}
                    className="w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                    value={sched.start}
                    onChange={(e) => updateDaySchedule(dayKey, { start: e.target.value })}
                  />
                  <span>–</span>
                  <input
                    type="time"
                    disabled={!sched.enabled}
                    className="w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 disabled:opacity-40 dark:border-slate-700"
                    value={sched.end}
                    onChange={(e) => updateDaySchedule(dayKey, { end: e.target.value })}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <label className="block space-y-1 text-sm">
          <span>{t("settings.outsideMessage")}</span>
          <textarea
            rows={2}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
            value={settings.operation.businessHours.outsideMessage}
            onChange={(e) =>
              setSettings({
                ...settings,
                operation: {
                  ...settings.operation,
                  businessHours: {
                    ...settings.operation.businessHours,
                    outsideMessage: e.target.value,
                  },
                },
              })
            }
          />
        </label>
      </section>

      {/* Email */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.emailSection")}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.emailAddress")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
            />
          </label>
        </div>

        <div className="grid gap-4 md:grid-cols-4">
          <label className="block space-y-1 text-sm md:col-span-2">
            <span>{t("settings.imapHost")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.email.imapHost}
              onChange={(e) =>
                setSettings({ ...settings, email: { ...settings.email, imapHost: e.target.value } })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.imapPort")}</span>
            <input
              type="number"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.email.imapPort}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  email: { ...settings.email, imapPort: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="flex items-center gap-2 pt-6 text-sm">
            <input
              type="checkbox"
              checked={settings.email.imapSecure}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  email: { ...settings.email, imapSecure: e.target.checked },
                })
              }
            />
            {t("settings.imapSecure")}
          </label>

          <label className="block space-y-1 text-sm md:col-span-2">
            <span>{t("settings.smtpHost")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.email.smtpHost}
              onChange={(e) =>
                setSettings({ ...settings, email: { ...settings.email, smtpHost: e.target.value } })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.smtpPort")}</span>
            <input
              type="number"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.email.smtpPort}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  email: { ...settings.email, smtpPort: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="flex items-center gap-2 pt-6 text-sm">
            <input
              type="checkbox"
              checked={settings.email.smtpSecure}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  email: { ...settings.email, smtpSecure: e.target.checked },
                })
              }
            />
            {t("settings.smtpSecure")}
          </label>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.pollIntervalSeconds")}</span>
            <input
              type="number"
              min="15"
              max="3600"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.email.pollIntervalSeconds}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  email: { ...settings.email, pollIntervalSeconds: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.contactFilter")}</span>
            <select
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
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
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={remotePin}
              onChange={(e) => setRemotePin(e.target.value)}
            />
          </label>
        </div>

        <label className="block space-y-1 text-sm">
          <span>{t("settings.blocklistLabel")}</span>
          <textarea
            rows={2}
            placeholder={t("settings.blocklistPlaceholder")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 font-mono text-xs dark:border-slate-700"
            value={emailBlocklistText}
            onChange={(e) => setEmailBlocklistText(e.target.value)}
          />
        </label>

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
            onClick={() =>
              void api
                .testEmail()
                .then((r) => (r.ok ? toast.success(r.message) : toast.error(r.message)))
                .catch((err: unknown) =>
                  toast.error(err instanceof Error ? err.message : String(err)),
                )
            }
            className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {t("settings.testEmail")}
          </button>
        </div>
      </section>

      {/* WhatsApp */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.whatsappSection")}</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.whatsappFilter")}</span>
            <select
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              value={settings.whatsapp.contactFilterMode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: {
                    ...settings.whatsapp,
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
            <span>{t("settings.debounceMs")}</span>
            <input
              type="number"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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
            <span>{t("settings.minDelayMs")}</span>
            <input
              type="number"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.whatsapp.minDelayMs}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, minDelayMs: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.maxDelayMs")}</span>
            <input
              type="number"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.whatsapp.maxDelayMs}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, maxDelayMs: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.maxPerMinute")}</span>
            <input
              type="number"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.whatsapp.maxMessagesPerMinute}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, maxMessagesPerMinute: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.maxPerHour")}</span>
            <input
              type="number"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.whatsapp.maxMessagesPerHour}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, maxMessagesPerHour: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm md:col-span-2">
            <span>{t("settings.ownerPhone")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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
              checked={settings.whatsapp.ignoreBroadcasts}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, ignoreBroadcasts: e.target.checked },
                })
              }
            />
            {t("settings.ignoreBroadcasts")}
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.whatsapp.ignoreNewsletters}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, ignoreNewsletters: e.target.checked },
                })
              }
            />
            {t("settings.ignoreNewsletters")}
          </label>
          <label className="inline-flex items-center gap-2">
            <input
              type="checkbox"
              checked={settings.whatsapp.sendComposing}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  whatsapp: { ...settings.whatsapp, sendComposing: e.target.checked },
                })
              }
            />
            {t("settings.sendComposing")}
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

        <label className="block space-y-1 text-sm">
          <span>{t("settings.blocklistLabel")}</span>
          <textarea
            rows={2}
            placeholder="5511999990000"
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 font-mono text-xs dark:border-slate-700"
            value={waBlocklistText}
            onChange={(e) => setWaBlocklistText(e.target.value)}
          />
        </label>
      </section>

      {/* Security, Language & Theme */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.securitySection")}</h2>
        <div className="grid gap-4 md:grid-cols-4">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.language")}</span>
            <select
              aria-label={t("settings.language")}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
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
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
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
            <span>{t("settings.defaultCountryCode")}</span>
            <input
              maxLength={2}
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 uppercase dark:border-slate-700"
              value={settings.general.defaultCountryCode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  general: {
                    ...settings.general,
                    defaultCountryCode: e.target.value.toUpperCase(),
                  },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.retentionDays")}</span>
            <input
              type="number"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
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
            className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-sm dark:border-slate-700"
            value={backupPassword}
            onChange={(e) => setBackupPassword(e.target.value)}
          />
          <button
            type="button"
            onClick={() => void handleExportBackup()}
            className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {t("settings.exportBackup")}
          </button>
          <label className="cursor-pointer rounded-xl border border-slate-300 px-3.5 py-1.5 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
            {t("settings.importBackup")}
            <input
              type="file"
              accept="application/json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file || !backupPassword) {
                  toast.warning(t("settings.provideBackupPassword"));
                  return;
                }
                void file
                  .text()
                  .then((text) =>
                    api.importBackup(backupPassword, JSON.parse(text) as EncryptedBackupEnvelope),
                  )
                  .then((res) =>
                    toast.success(
                      `Imported ${res.clients} clients, ${res.guidelines} guidelines, ${res.templates} templates.`,
                    ),
                  )
                  .catch((err: unknown) =>
                    toast.error(err instanceof Error ? err.message : String(err)),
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
                .then((r) => toast.success(`Cleaned ${r.deletedMessages} messages.`))
                .catch((err: unknown) =>
                  toast.error(err instanceof Error ? err.message : String(err)),
                )
            }
            className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {t("settings.runRetention")}
          </button>
        </div>
      </section>

      {/* Diagnostics & Support */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">{t("settings.diagnosticsSection")}</h2>
            <p className="text-xs text-slate-500">{t("settings.diagnosticsPrivacyNote")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={loadingDiag}
              onClick={() => void loadDiagnosticLogs()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingDiag ? "animate-spin" : ""}`} />
              {t("common.refresh")}
            </button>
            <button
              type="button"
              onClick={() => void handleExportDiagnostics()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <Download className="h-3.5 w-3.5" />
              {t("settings.exportDiagnostics")}
            </button>
          </div>
        </div>

        <div className="max-h-56 overflow-y-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-200 dark:border-slate-800">
          {diagLogs.length === 0 ? (
            <p className="text-slate-400">{t("common.empty")}</p>
          ) : (
            <ul className="space-y-1">
              {diagLogs.map((entry, idx) => (
                <li key={`${entry.timestamp}-${idx}`} className="flex flex-wrap gap-2">
                  <span className="text-slate-500">{entry.timestamp.slice(11, 19)}</span>
                  <span
                    className={`rounded px-1 text-[10px] font-bold uppercase ${
                      entry.level === "error"
                        ? "bg-red-500/20 text-red-300"
                        : entry.level === "warn"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {entry.level}
                  </span>
                  <span className="text-brand-300">[{entry.scope}]</span>
                  <span className="break-all text-slate-100">{entry.message}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
