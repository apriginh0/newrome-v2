import { useEffect, useState } from "react";
import { Copy, Puzzle, RefreshCw, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AppSettings, EncryptedBackupEnvelope } from "@newrome/shared";
import { useToast } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";

interface SecuritySettingsTabProps {
  api: ApiClient;
  settings: AppSettings;
  setSettings: (next: AppSettings) => void;
  datajudApiKey: string;
  setDatajudApiKey: (val: string) => void;
  backupPassword: string;
  setBackupPassword: (val: string) => void;
  includeHistoryBackup: boolean;
  setIncludeHistoryBackup: (val: boolean) => void;
  onExportBackup: () => void;
}

export function SecuritySettingsTab({
  api,
  settings,
  setSettings,
  datajudApiKey,
  setDatajudApiKey,
  backupPassword,
  setBackupPassword,
  includeHistoryBackup,
  setIncludeHistoryBackup,
  onExportBackup,
}: SecuritySettingsTabProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [extToken, setExtToken] = useState<string>("");
  const [rotatingToken, setRotatingToken] = useState(false);

  const serverBaseUrl =
    typeof api.getBaseUrl === "function" ? api.getBaseUrl() : "http://127.0.0.1:3456";

  useEffect(() => {
    if (typeof api.getExtensionConfig !== "function") return;
    void api
      .getExtensionConfig()
      .then((res) => setExtToken(res.token))
      .catch(() => {});
  }, [api]);

  const copyText = async (value: string) => {
    if (!value) return;
    try {
      await navigator.clipboard?.writeText(value);
      toast.success(t("settings.extensionCopiedToast"));
    } catch {
      toast.info(value);
    }
  };

  const handleRotateExtensionToken = async () => {
    if (rotatingToken || typeof api.rotateExtensionToken !== "function") return;
    setRotatingToken(true);
    try {
      const res = await api.rotateExtensionToken();
      setExtToken(res.token);
      toast.success(t("settings.extensionRotatedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setRotatingToken(false);
    }
  };

  return (
    <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <h2 className="text-lg font-semibold">{t("settings.securitySection")}</h2>
      <div className="grid gap-4 md:grid-cols-3">
        <label className="block space-y-1 text-sm">
          <span>{t("settings.theme")}</span>
          <select
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
            value={settings.general.theme}
            onChange={(e) => {
              const nextTheme = e.target.value as AppSettings["general"]["theme"];
              setSettings({
                ...settings,
                general: {
                  ...settings.general,
                  theme: nextTheme,
                },
              });
            }}
          >
            <option value="system">{t("themes.system")}</option>
            <option value="light">{t("themes.light")}</option>
            <option value="dark">{t("themes.dark")}</option>
            <option value="olinda">{t("themes.olinda")}</option>
            <option value="manguebeat">{t("themes.manguebeat")}</option>
            <option value="cordel">{t("themes.cordel")}</option>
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

      <div className="grid gap-4 md:grid-cols-2">
        <label className="block space-y-1 text-sm">
          <span>{t("settings.oabNumber")}</span>
          <input
            placeholder="123456"
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
            value={settings.general.oabNumber ?? ""}
            onChange={(e) =>
              setSettings({
                ...settings,
                general: { ...settings.general, oabNumber: e.target.value },
              })
            }
          />
        </label>
        <label className="block space-y-1 text-sm">
          <span>{t("settings.oabState")}</span>
          <input
            maxLength={2}
            placeholder="SP"
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 uppercase dark:border-slate-700"
            value={settings.general.oabState ?? ""}
            onChange={(e) =>
              setSettings({
                ...settings,
                general: { ...settings.general, oabState: e.target.value.toUpperCase() },
              })
            }
          />
        </label>
      </div>

      <label className="block space-y-1 text-sm">
        <span>
          {t("settings.datajudApiKey")}{" "}
          {settings.general.hasDatajudApiKey && (
            <em className="text-emerald-600">({t("settings.keySaved")})</em>
          )}
        </span>
        <input
          type="password"
          className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
          value={datajudApiKey}
          onChange={(e) => setDatajudApiKey(e.target.value)}
        />
        <span className="block text-xs text-slate-500">{t("settings.datajudHint")}</span>
      </label>

      <label className="inline-flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeHistoryBackup}
          onChange={(e) => setIncludeHistoryBackup(e.target.checked)}
        />
        {t("settings.includeHistoryBackup")}
      </label>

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
          onClick={onExportBackup}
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
                    t("settings.backupImportedToast", {
                      clients: res.clients,
                      guidelines: res.guidelines,
                      templates: res.templates,
                      cases: res.cases ?? 0,
                      documents: res.documents ?? 0,
                      leads: res.leads ?? 0,
                    }),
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
              .then((r) =>
                toast.success(
                  t("settings.retentionCleanedToast", {
                    messages: r.deletedMessages,
                    audits: r.deletedAuditLogs,
                  }),
                ),
              )
              .catch((err: unknown) =>
                toast.error(err instanceof Error ? err.message : String(err)),
              )
          }
          className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          {t("settings.runRetention")}
        </button>
      </div>

      <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/40 dark:text-slate-300">
        <div className="flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <span>{t("settings.backupPortabilityTitle")}</span>
        </div>
        <p>{t("settings.backupPortabilityNote")}</p>
        <p className="text-slate-500 dark:text-slate-400">{t("settings.diskEncryptionNote")}</p>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-800/40">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Puzzle className="h-4 w-4 text-brand-600 dark:text-brand-400" />
            <span>{t("settings.extensionSection")}</span>
          </div>
          <button
            type="button"
            disabled={rotatingToken}
            onClick={() => void handleRotateExtensionToken()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3 w-3 ${rotatingToken ? "animate-spin" : ""}`} />
            {t("settings.extensionRotateToken")}
          </button>
        </div>
        <p className="text-xs text-slate-500">{t("settings.extensionHint")}</p>
        <div className="grid gap-3 md:grid-cols-2">
          <div className="space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              {t("settings.extensionUrl")}
            </span>
            <div className="flex gap-1.5">
              <input
                readOnly
                aria-label={t("settings.extensionUrl")}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                value={serverBaseUrl}
              />
              <button
                type="button"
                onClick={() => void copyText(serverBaseUrl)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
                {t("settings.extensionCopyUrl")}
              </button>
            </div>
          </div>
          <div className="space-y-1 text-xs">
            <span className="font-medium text-slate-600 dark:text-slate-300">
              {t("settings.extensionToken")}
            </span>
            <div className="flex gap-1.5">
              <input
                readOnly
                type="password"
                aria-label={t("settings.extensionToken")}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-900"
                value={extToken}
              />
              <button
                type="button"
                disabled={!extToken}
                onClick={() => void copyText(extToken)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
                {t("settings.extensionCopyToken")}
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
