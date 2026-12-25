import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AppSettings, ContactFilterMode } from "@newrome/shared";

interface WhatsAppSettingsTabProps {
  settings: AppSettings;
  setSettings: (next: AppSettings) => void;
  waBlocklistText: string;
  setWaBlocklistText: (val: string) => void;
}

export function WhatsAppSettingsTab({
  settings,
  setSettings,
  waBlocklistText,
  setWaBlocklistText,
}: WhatsAppSettingsTabProps) {
  const { t } = useTranslation();

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-lg font-semibold">{t("settings.whatsappSection")}</h2>
      <div className="grid gap-4 md:grid-cols-2">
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
            <option value="registered_only">{t("filters.registered_only")}</option>
            <option value="all">{t("filters.all")}</option>
            <option value="blocklist">{t("filters.blocklist")}</option>
          </select>
        </label>
        <label className="block space-y-1 text-sm">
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
      </div>

      <details className="group rounded-xl border border-slate-200 p-4 dark:border-slate-800">
        <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-semibold text-slate-700 dark:text-slate-200">
          <span>{t("settings.advancedOptions")}</span>
          <ChevronDown className="h-4 w-4 transition group-open:rotate-180" />
        </summary>
        <div className="mt-4 space-y-4">
          <div className="grid gap-4 md:grid-cols-3">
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
                    whatsapp: {
                      ...settings.whatsapp,
                      handoffPauseMinutes: Number(e.target.value),
                    },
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
                    whatsapp: {
                      ...settings.whatsapp,
                      maxMessagesPerMinute: Number(e.target.value),
                    },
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
                    whatsapp: {
                      ...settings.whatsapp,
                      maxMessagesPerHour: Number(e.target.value),
                    },
                  })
                }
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span>{t("settings.maxPerDay")}</span>
              <input
                type="number"
                min="1"
                max="5000"
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
                value={settings.whatsapp.maxMessagesPerDay ?? 500}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    whatsapp: {
                      ...settings.whatsapp,
                      maxMessagesPerDay: Number(e.target.value),
                    },
                  })
                }
              />
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-sm">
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
        </div>
      </details>
    </section>
  );
}
