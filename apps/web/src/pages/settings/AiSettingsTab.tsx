import { AlertTriangle, Terminal } from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  AIProviderType,
  AppSettings,
  CliToolId,
  CliToolStatus,
  OperationMode,
  OutsideHoursBehavior,
} from "@newrome/shared";
import { useToast } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";
import { AI_PRESETS, getSuggestedModelsForProvider, type AIPreset } from "../../lib/presets";
import { OllamaSetupCard } from "./OllamaSetupCard";

const DAY_KEYS = ["1", "2", "3", "4", "5", "6", "0"] as const;

interface AiSettingsTabProps {
  api: ApiClient;
  settings: AppSettings;
  setSettings: (next: AppSettings) => void;
  apiKey: string;
  setApiKey: (val: string) => void;
  cliTools: CliToolStatus[];
  onApplyPreset: (preset: AIPreset) => void;
  onReloadSavedSettings?: () => Promise<void> | void;
}

export function AiSettingsTab({
  api,
  settings,
  setSettings,
  apiKey,
  setApiKey,
  cliTools,
  onApplyPreset,
  onReloadSavedSettings,
}: AiSettingsTabProps) {
  const { t } = useTranslation();
  const toast = useToast();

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

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-lg font-semibold">{t("settings.aiSection")}</h2>
        <div className="flex items-start gap-2 rounded-xl bg-brand-50 p-3 text-xs text-brand-900 dark:bg-brand-950/40 dark:text-brand-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{t("security.lgpdNotice")}</span>
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-500">{t("settings.quickPresets")}</p>
          <div className="flex flex-wrap gap-1.5">
            {AI_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => onApplyPreset(preset)}
                className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-brand-600 dark:hover:bg-brand-950/60"
              >
                {preset.label}
              </button>
            ))}
          </div>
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
              <option value="cli">{t("settings.cliProviderOption")}</option>
            </select>
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.model")}</span>
            <input
              list="ai-model-suggestions"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.ai.model}
              onChange={(e) =>
                setSettings({ ...settings, ai: { ...settings.ai, model: e.target.value } })
              }
            />
            <datalist id="ai-model-suggestions">
              {getSuggestedModelsForProvider(settings.ai.provider, settings.ai.baseUrl).map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
          </label>
          {settings.ai.provider === "cli" ? (
            <div className="space-y-3 md:col-span-2">
              <label className="block space-y-1 text-sm">
                <span>{t("settings.cliTool")}</span>
                <select
                  className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
                  value={settings.ai.cliTool ?? "antigravity"}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      ai: { ...settings.ai, cliTool: e.target.value as CliToolId },
                    })
                  }
                >
                  <option value="antigravity">Antigravity CLI (agy — Google / AI Pro)</option>
                  <option value="claude">Claude Code (Claude Pro / Max)</option>
                  <option value="codex">Codex CLI (ChatGPT Plus / Pro)</option>
                </select>
              </label>
              <div className="flex items-start gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs text-indigo-900 dark:border-indigo-900/60 dark:bg-indigo-950/30 dark:text-indigo-200">
                <Terminal className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="space-y-2">
                  <p>{t("settings.cliNotice")}</p>
                  {cliTools.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {cliTools.map((tool) => (
                        <span
                          key={tool.id}
                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-0.5 text-[11px] font-medium ${
                            tool.available
                              ? "border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                              : "border-slate-300 bg-white/80 text-slate-600 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300"
                          }`}
                        >
                          <span>{tool.command}</span>
                          <span>
                            (
                            {tool.available
                              ? t("settings.cliInstalled")
                              : t("settings.cliNotFound")}
                            )
                          </span>
                          <code className="opacity-75">
                            {t("settings.cliLoginHint")} {tool.loginCommand}
                          </code>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <>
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
            </>
          )}
        </div>

        {settings.ai.provider === "ollama" && (
          <OllamaSetupCard
            api={api}
            onSelectPreset={onApplyPreset}
            onCalibrationSynced={onReloadSavedSettings}
            onActivatedModel={(modelName) =>
              setSettings({
                ...settings,
                ai: {
                  ...settings.ai,
                  provider: "ollama",
                  model: modelName,
                  baseUrl: "http://127.0.0.1:11434",
                  timeoutMs: Math.max(settings.ai.timeoutMs, 90000),
                },
              })
            }
          />
        )}

        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span>{t("settings.maxOutputTokens")}</span>
            <input
              type="number"
              min="128"
              max="8192"
              step="128"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.ai.maxOutputTokens ?? 1024}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  ai: { ...settings.ai, maxOutputTokens: Number(e.target.value) },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("settings.dailyCostLimitUsd")}</span>
            <input
              type="number"
              min="0"
              max="1000"
              step="0.5"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={settings.ai.dailyCostLimitUsd ?? 5}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  ai: { ...settings.ai, dailyCostLimitUsd: Number(e.target.value) },
                })
              }
            />
            <span className="block text-xs text-slate-500">{t("settings.dailyCostHint")}</span>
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
                .testAI({
                  provider: settings.ai.provider,
                  model: settings.ai.model,
                  baseUrl: settings.ai.baseUrl,
                  cliTool: settings.ai.cliTool,
                  ...(apiKey ? { apiKey } : {}),
                })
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
              <option value="simulation">{t("modes.simulation")}</option>
              <option value="copilot">{t("modes.copilot")}</option>
              <option value="hybrid">{t("modes.hybrid")}</option>
              <option value="autonomous">{t("modes.autonomous")}</option>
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

        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
          <label className="inline-flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={settings.operation.botDisclosureEnabled !== false}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  operation: {
                    ...settings.operation,
                    botDisclosureEnabled: e.target.checked,
                  },
                })
              }
            />
            {t("settings.botDisclosureEnabled")}
          </label>
          <p className="text-xs text-slate-500">{t("settings.botDisclosureHint")}</p>
          {settings.operation.botDisclosureEnabled !== false && (
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">
                {t("settings.botDisclosureText")}
              </span>
              <input
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
                value={
                  settings.operation.botDisclosureText ?? "🤖 Assistente virtual do escritório:"
                }
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    operation: {
                      ...settings.operation,
                      botDisclosureText: e.target.value,
                    },
                  })
                }
              />
            </label>
          )}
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
                  businessHours: {
                    ...settings.operation.businessHours,
                    enabled: e.target.checked,
                  },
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
              <option value="copilot">{t("outsideBehaviors.copilot")}</option>
              <option value="ignore">{t("outsideBehaviors.ignore")}</option>
              <option value="auto_reply_message">{t("outsideBehaviors.auto_reply_message")}</option>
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
    </div>
  );
}
