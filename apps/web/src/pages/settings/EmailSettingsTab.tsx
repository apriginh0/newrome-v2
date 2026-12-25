import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AppSettings, ContactFilterMode } from "@newrome/shared";
import { useToast } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";
import { EMAIL_PRESETS, type EmailPreset } from "../../lib/presets";

interface EmailSettingsTabProps {
  api: ApiClient;
  settings: AppSettings;
  setSettings: (next: AppSettings) => void;
  emailPassword: string;
  setEmailPassword: (val: string) => void;
  remotePin: string;
  setRemotePin: (val: string) => void;
  emailBlocklistText: string;
  setEmailBlocklistText: (val: string) => void;
  selectedEmailPresetId: string | null;
  onApplyEmailPreset: (preset: EmailPreset) => void;
}

export function EmailSettingsTab({
  api,
  settings,
  setSettings,
  emailPassword,
  setEmailPassword,
  remotePin,
  setRemotePin,
  emailBlocklistText,
  setEmailBlocklistText,
  selectedEmailPresetId,
  onApplyEmailPreset,
}: EmailSettingsTabProps) {
  const { t } = useTranslation();
  const toast = useToast();

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-lg font-semibold">{t("settings.emailSection")}</h2>
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-slate-500">{t("settings.quickPresets")}</p>
        <div className="flex flex-wrap gap-1.5">
          {EMAIL_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onApplyEmailPreset(preset)}
              className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                selectedEmailPresetId === preset.id
                  ? "border-brand-500 bg-brand-50 text-brand-700 dark:bg-brand-950/60 dark:text-brand-300"
                  : "border-slate-300 bg-slate-50 text-slate-700 hover:border-brand-400 hover:bg-brand-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
        {selectedEmailPresetId && (
          <p className="rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {t(
              EMAIL_PRESETS.find((p) => p.id === selectedEmailPresetId)?.hintKey ??
                "settings.emailPresets.gmailHint",
            )}
          </p>
        )}
      </div>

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
        <label className="block space-y-1 text-sm">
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
            <option value="registered_only">{t("filters.registered_only")}</option>
            <option value="all">{t("filters.all")}</option>
            <option value="blocklist">{t("filters.blocklist")}</option>
          </select>
        </label>
      </div>

      <details className="group rounded-xl border border-slate-200 p-4 dark:border-slate-800">
        <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-slate-700 dark:text-slate-200">
          <span>{t("settings.advancedOptions")}</span>
          <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
        </summary>
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-4">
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

          <div className="grid gap-4 md:grid-cols-2">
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
        </div>
      </details>

      <div>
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
  );
}
