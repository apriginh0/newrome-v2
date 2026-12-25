import { useState } from "react";
import { Download, Radio, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AppSettings } from "@newrome/shared";
import { useToast } from "../../components/ToastProvider";
import type { ApiClient, DiagnosticLogEntry } from "../../lib/api";

interface DiagnosticsTabProps {
  api: ApiClient;
  settings: AppSettings;
  setSettings: (next: AppSettings) => void;
  telemetryToken: string;
  setTelemetryToken: (val: string) => void;
  diagLogs: DiagnosticLogEntry[];
  loadingDiag: boolean;
  onRefresh: () => void;
  onExportDiagnostics: () => void;
}

export function DiagnosticsTab({
  api,
  settings,
  setSettings,
  telemetryToken,
  setTelemetryToken,
  diagLogs,
  loadingDiag,
  onRefresh,
  onExportDiagnostics,
}: DiagnosticsTabProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [testingPulse, setTestingPulse] = useState(false);

  const handleTestPulse = async () => {
    if (testingPulse || typeof api.sendTelemetryTest !== "function") return;
    setTestingPulse(true);
    try {
      const res = await api.sendTelemetryTest();
      if (res.ok) {
        toast.success(t("settings.telemetryTestSuccess"));
      } else {
        toast.warning(res.message);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setTestingPulse(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{t("settings.diagnosticsSection")}</h2>
          <p className="text-xs text-slate-500">{t("settings.diagnosticsPrivacyNote")}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={testingPulse}
            onClick={() => void handleTestPulse()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Radio className="h-3.5 w-3.5" />
            {t("settings.telemetryTestBtn")}
          </button>
          <button
            type="button"
            disabled={loadingDiag}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingDiag ? "animate-spin" : ""}`} />
            {t("common.refresh")}
          </button>
          <button
            type="button"
            onClick={onExportDiagnostics}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
          >
            <Download className="h-3.5 w-3.5" />
            {t("settings.exportDiagnostics")}
          </button>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-800/40">
        <label className="flex items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={settings.security.telemetryEnabled !== false}
            onChange={(e) =>
              setSettings({
                ...settings,
                security: {
                  ...settings.security,
                  telemetryEnabled: e.target.checked,
                },
              })
            }
          />
          <span className="space-y-0.5">
            <span className="block font-medium text-slate-800 dark:text-slate-100">
              {t("settings.telemetryEnabledLabel")}
            </span>
            <span className="block text-xs text-slate-500 dark:text-slate-400">
              {t("settings.telemetryEnabledHint")}
            </span>
          </span>
        </label>

        <div className="grid gap-3 md:grid-cols-2">
          <label className="block space-y-1 text-xs">
            <span>{t("settings.telemetryUrlLabel")}</span>
            <input
              placeholder="https://newrome-telemetry.exemplo.workers.dev/v1/telemetry"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              value={settings.security.telemetryUrl ?? ""}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  security: { ...settings.security, telemetryUrl: e.target.value },
                })
              }
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span>
              {t("settings.telemetryTokenLabel")}{" "}
              {settings.security.hasTelemetryToken && (
                <em className="text-emerald-600">({t("settings.keySaved")})</em>
              )}
            </span>
            <input
              type="password"
              placeholder="INGEST_TOKEN"
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900"
              value={telemetryToken}
              onChange={(e) => setTelemetryToken(e.target.value)}
            />
          </label>
        </div>
      </div>

      <div className="max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-slate-950 p-3 font-mono text-xs text-slate-200 dark:border-slate-800">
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
  );
}
