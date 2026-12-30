import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Bot, Mail, MessageCircle, Shield, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AppSettings, CliToolStatus } from "@newrome/shared";
import { CardSkeleton } from "../components/Skeleton";
import { useToast } from "../components/ToastProvider";
import type { ApiClient, AuthConfig, DiagnosticLogEntry } from "../lib/api";
import type { AIPreset, EmailPreset } from "../lib/presets";
import { AiSettingsTab } from "./settings/AiSettingsTab";
import { DiagnosticsTab } from "./settings/DiagnosticsTab";
import { EmailSettingsTab } from "./settings/EmailSettingsTab";
import { SecuritySettingsTab } from "./settings/SecuritySettingsTab";
import { TeamSettingsTab } from "./settings/TeamSettingsTab";
import { WhatsAppSettingsTab } from "./settings/WhatsAppSettingsTab";

type SettingsTab = "ai" | "email" | "whatsapp" | "security" | "team" | "diagnostics";

const TABS: Array<{ id: SettingsTab; icon: typeof Bot; labelKey: string }> = [
  { id: "ai", icon: Bot, labelKey: "settings.tabs.ai" },
  { id: "email", icon: Mail, labelKey: "settings.tabs.email" },
  { id: "whatsapp", icon: MessageCircle, labelKey: "settings.tabs.whatsapp" },
  { id: "security", icon: Shield, labelKey: "settings.tabs.security" },
  { id: "team", icon: Users, labelKey: "settings.tabs.team" },
  { id: "diagnostics", icon: Activity, labelKey: "settings.tabs.diagnostics" },
];

function parseBlocklistText(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function serializeState(
  settings: AppSettings,
  emailBlocklistText: string,
  waBlocklistText: string,
  apiKey: string,
  emailPassword: string,
  remotePin: string,
  datajudApiKey: string,
): string {
  return JSON.stringify({
    settings,
    emailBlocklist: parseBlocklistText(emailBlocklistText),
    waBlocklist: parseBlocklistText(waBlocklistText),
    hasNewSecrets: Boolean(apiKey || emailPassword || remotePin || datajudApiKey),
  });
}

export function SettingsPage({
  api,
  onSettingsChanged,
  onDirtyChange,
  onSessionUpgraded,
}: {
  api: ApiClient;
  onSettingsChanged: (settings: AppSettings) => void;
  onDirtyChange?: (dirty: boolean) => void;
  onSessionUpgraded?: (auth: AuthConfig) => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [activeTab, setActiveTab] = useState<SettingsTab>("ai");
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [savedSettings, setSavedSettings] = useState<AppSettings | null>(null);
  const [apiKey, setApiKey] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [remotePin, setRemotePin] = useState("");
  const [datajudApiKey, setDatajudApiKey] = useState("");
  const [telemetryToken, setTelemetryToken] = useState("");
  const [cliTools, setCliTools] = useState<CliToolStatus[]>([]);
  const [backupPassword, setBackupPassword] = useState("");
  const [includeHistoryBackup, setIncludeHistoryBackup] = useState(false);
  const [selectedEmailPresetId, setSelectedEmailPresetId] = useState<string | null>(null);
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

  const reloadSavedSettings = useCallback(async () => {
    try {
      const fresh = await api.getSettings();
      setSettings(fresh);
      setSavedSettings(fresh);
      onSettingsChanged(fresh);
    } catch {
      // ignore reload error
    }
  }, [api, onSettingsChanged]);

  useEffect(() => {
    void api.getSettings().then((loaded) => {
      setSettings(loaded);
      setSavedSettings(loaded);
      setEmailBlocklistText(loaded.email.blocklist.join("\n"));
      setWaBlocklistText(loaded.whatsapp.blocklist.join("\n"));
    });
    void loadDiagnosticLogs();
    if (typeof api.getCliToolsStatus === "function") {
      void api
        .getCliToolsStatus()
        .then((res) => setCliTools(Array.isArray(res.tools) ? res.tools : []))
        .catch(() => {});
    }
  }, [api, loadDiagnosticLogs]);

  const isDirty = useMemo(() => {
    if (!settings || !savedSettings) return false;
    const current = serializeState(
      settings,
      emailBlocklistText,
      waBlocklistText,
      apiKey,
      emailPassword,
      remotePin,
      datajudApiKey,
    );
    const baseline = serializeState(
      savedSettings,
      savedSettings.email.blocklist.join("\n"),
      savedSettings.whatsapp.blocklist.join("\n"),
      "",
      "",
      "",
      "",
    );
    return current !== baseline;
  }, [
    settings,
    savedSettings,
    emailBlocklistText,
    waBlocklistText,
    apiKey,
    emailPassword,
    remotePin,
    datajudApiKey,
  ]);

  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => {
      onDirtyChange?.(false);
    };
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  if (!settings) {
    return (
      <div className="space-y-4">
        <CardSkeleton rows={4} />
        <CardSkeleton rows={3} />
      </div>
    );
  }

  const handleDiscard = () => {
    if (!savedSettings) return;
    setSettings(savedSettings);
    setEmailBlocklistText(savedSettings.email.blocklist.join("\n"));
    setWaBlocklistText(savedSettings.whatsapp.blocklist.join("\n"));
    setApiKey("");
    setEmailPassword("");
    setRemotePin("");
    setDatajudApiKey("");
    void i18n.changeLanguage(savedSettings.general.language);
    toast.info(t("settings.changesDiscarded"));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const updated = await api.updateSettings({
        ai: {
          provider: settings.ai.provider,
          model: settings.ai.model,
          baseUrl: settings.ai.baseUrl,
          cliTool: settings.ai.cliTool ?? "antigravity",
          timeoutMs: settings.ai.timeoutMs,
          maxOutputTokens: settings.ai.maxOutputTokens ?? 1024,
          dailyCostLimitUsd: settings.ai.dailyCostLimitUsd ?? 5,
          piiMaskingEnabled: settings.ai.piiMaskingEnabled,
          ...(apiKey ? { apiKey } : {}),
        },
        operation: {
          mode: settings.operation.mode,
          autoReplyMinConfidence: settings.operation.autoReplyMinConfidence,
          copilotMinConfidence: settings.operation.copilotMinConfidence,
          botDisclosureEnabled: settings.operation.botDisclosureEnabled ?? true,
          botDisclosureText:
            settings.operation.botDisclosureText ?? "🤖 Assistente virtual do escritório:",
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
          maxMessagesPerDay: settings.whatsapp.maxMessagesPerDay ?? 500,
          transcribeAudioEnabled: settings.whatsapp.transcribeAudioEnabled,
          mobileApprovalEnabled: settings.whatsapp.mobileApprovalEnabled,
          ownerPhone: settings.whatsapp.ownerPhone,
        },
        security: {
          retentionDays: settings.security.retentionDays,
          telemetryEnabled: settings.security.telemetryEnabled !== false,
          telemetryUrl: settings.security.telemetryUrl ?? "",
          ...(telemetryToken ? { telemetryIngestToken: telemetryToken } : {}),
          lanAccessEnabled: settings.security.lanAccessEnabled === true,
          sessionIdleMinutes: settings.security.sessionIdleMinutes ?? 30,
          sessionDailyCutoffHour: settings.security.sessionDailyCutoffHour ?? 4,
        },
        general: {
          language: settings.general.language,
          theme: settings.general.theme,
          defaultCountryCode: settings.general.defaultCountryCode.toUpperCase().slice(0, 2),
          oabNumber: settings.general.oabNumber ?? "",
          oabState: (settings.general.oabState ?? "").toUpperCase().slice(0, 2),
          ...(datajudApiKey ? { datajudApiKey } : {}),
        },
      });
      const lanChanged =
        savedSettings !== null &&
        (savedSettings.security.lanAccessEnabled === true) !==
          (updated.security.lanAccessEnabled === true);
      setSettings(updated);
      setSavedSettings(updated);
      setEmailBlocklistText(updated.email.blocklist.join("\n"));
      setWaBlocklistText(updated.whatsapp.blocklist.join("\n"));
      setApiKey("");
      setEmailPassword("");
      setRemotePin("");
      setDatajudApiKey("");
      setTelemetryToken("");
      if (lanChanged && window.newromeDesktop?.setLanMode) {
        void window.newromeDesktop.setLanMode(updated.security.lanAccessEnabled === true);
      }
      await i18n.changeLanguage(updated.general.language);
      onSettingsChanged(updated);
      toast.success(t("settings.saved"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const applyAiPreset = (preset: AIPreset) => {
    setSettings({
      ...settings,
      ai: {
        ...settings.ai,
        provider: preset.provider,
        model: preset.model,
        baseUrl: preset.baseUrl,
        ...(preset.cliTool ? { cliTool: preset.cliTool } : {}),
      },
    });
    toast.info(t("settings.presetApplied", { name: preset.label }));
  };

  const applyEmailPreset = (preset: EmailPreset) => {
    setSelectedEmailPresetId(preset.id);
    setSettings({
      ...settings,
      email: {
        ...settings.email,
        imapHost: preset.imapHost,
        imapPort: preset.imapPort,
        imapSecure: preset.imapSecure,
        smtpHost: preset.smtpHost,
        smtpPort: preset.smtpPort,
        smtpSecure: preset.smtpSecure,
      },
    });
    toast.info(t("settings.presetApplied", { name: preset.label }));
  };

  const handleExportBackup = async () => {
    if (backupPassword.length < 8) {
      toast.warning(t("settings.backupPasswordShort"));
      return;
    }
    try {
      const envelope = await api.exportBackup(backupPassword, false, includeHistoryBackup);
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
    <div className="space-y-6 pb-20">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t("settings.title")}</h1>
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label={t("settings.language")}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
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
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave()}
            className="rounded-xl bg-brand-600 px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-brand-700 disabled:opacity-50"
          >
            {t("common.save")}
          </button>
        </div>
      </div>

      <div
        role="tablist"
        aria-label={t("settings.title")}
        className="flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
      >
        {TABS.map((tab, idx) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`settings-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={`settings-panel-${tab.id}`}
              tabIndex={active ? 0 : -1}
              onClick={() => setActiveTab(tab.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") {
                  e.preventDefault();
                  const next = TABS[(idx + 1) % TABS.length];
                  if (next) setActiveTab(next.id);
                } else if (e.key === "ArrowLeft") {
                  e.preventDefault();
                  const prev = TABS[(idx - 1 + TABS.length) % TABS.length];
                  if (prev) setActiveTab(prev.id);
                }
              }}
              className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                active
                  ? "bg-brand-600 text-white shadow-2xs"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t(tab.labelKey)}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`settings-panel-${activeTab}`}
        aria-labelledby={`settings-tab-${activeTab}`}
      >
        {activeTab === "ai" && (
          <AiSettingsTab
            api={api}
            settings={settings}
            setSettings={setSettings}
            apiKey={apiKey}
            setApiKey={setApiKey}
            cliTools={cliTools}
            onApplyPreset={applyAiPreset}
            onReloadSavedSettings={reloadSavedSettings}
          />
        )}

        {activeTab === "email" && (
          <EmailSettingsTab
            api={api}
            settings={settings}
            setSettings={setSettings}
            emailPassword={emailPassword}
            setEmailPassword={setEmailPassword}
            remotePin={remotePin}
            setRemotePin={setRemotePin}
            emailBlocklistText={emailBlocklistText}
            setEmailBlocklistText={setEmailBlocklistText}
            selectedEmailPresetId={selectedEmailPresetId}
            onApplyEmailPreset={applyEmailPreset}
          />
        )}

        {activeTab === "whatsapp" && (
          <WhatsAppSettingsTab
            settings={settings}
            setSettings={setSettings}
            waBlocklistText={waBlocklistText}
            setWaBlocklistText={setWaBlocklistText}
          />
        )}

        {activeTab === "security" && (
          <SecuritySettingsTab
            api={api}
            settings={settings}
            setSettings={setSettings}
            datajudApiKey={datajudApiKey}
            setDatajudApiKey={setDatajudApiKey}
            backupPassword={backupPassword}
            setBackupPassword={setBackupPassword}
            includeHistoryBackup={includeHistoryBackup}
            setIncludeHistoryBackup={setIncludeHistoryBackup}
            onExportBackup={() => void handleExportBackup()}
          />
        )}

        {activeTab === "team" && (
          <TeamSettingsTab
            api={api}
            settings={settings}
            setSettings={setSettings}
            onSessionUpgraded={onSessionUpgraded}
          />
        )}

        {activeTab === "diagnostics" && (
          <DiagnosticsTab
            api={api}
            settings={settings}
            setSettings={setSettings}
            telemetryToken={telemetryToken}
            setTelemetryToken={setTelemetryToken}
            diagLogs={diagLogs}
            loadingDiag={loadingDiag}
            onRefresh={() => void loadDiagnosticLogs()}
            onExportDiagnostics={() => void handleExportDiagnostics()}
          />
        )}
      </div>

      {isDirty && (
        <div
          role="region"
          aria-label={t("settings.unsavedBanner")}
          className="animate-toast-in sticky bottom-3 z-30 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brand-200 bg-white/95 px-5 py-3 shadow-xl backdrop-blur dark:border-brand-800 dark:bg-slate-900/95"
        >
          <span className="text-sm font-medium text-slate-800 dark:text-slate-100">
            {t("settings.unsavedBanner")}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleDiscard}
              className="rounded-xl border border-slate-300 px-3.5 py-1.5 text-sm font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {t("settings.discardChanges")}
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-xl bg-brand-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {t("common.save")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
