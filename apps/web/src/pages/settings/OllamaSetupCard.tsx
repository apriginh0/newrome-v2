import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  HardDrive,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { OllamaSystemStatus } from "@newrome/shared";
import { useToast } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";
import { AI_PRESETS, type AIPreset } from "../../lib/presets";

interface OllamaSetupCardProps {
  api: ApiClient;
  onSelectPreset: (preset: AIPreset) => void;
  onActivatedModel: (modelName: string) => void;
  onCalibrationSynced?: () => Promise<void> | void;
}

const ACTIVE_PHASES = new Set(["checking", "pulling", "calibrating", "warming_up"]);
const LINUX_INSTALL_CMD = "curl -fsSL https://ollama.com/install.sh | sh";
const WINDOWS_DOWNLOAD_URL = "https://ollama.com/download/windows";

export function OllamaSetupCard({
  api,
  onSelectPreset,
  onActivatedModel,
  onCalibrationSynced,
}: OllamaSetupCardProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [status, setStatus] = useState<OllamaSystemStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [allowLowRamOverride, setAllowLowRamOverride] = useState(false);
  const [showOfflineGuide, setShowOfflineGuide] = useState(false);
  const prevPhaseRef = useRef<string>("idle");

  const loadStatus = useCallback(
    async (backgroundPoll = false) => {
      setError(null);
      try {
        const next = await api.getOllamaStatus(backgroundPoll);
        setStatus(next);
        const nextPhase = next.installProgress.phase;
        if (nextPhase === "ready" && prevPhaseRef.current !== "ready") {
          onActivatedModel(next.calibratedModelName);
          await onCalibrationSynced?.();
        }
        prevPhaseRef.current = nextPhase;
      } catch (err) {
        setError(err instanceof Error ? err.message : t("common.loadError"));
      } finally {
        setLoading(false);
      }
    },
    [api, onActivatedModel, onCalibrationSynced, t],
  );

  useEffect(() => {
    void loadStatus(false);
  }, [loadStatus]);

  const isInstalling = status ? ACTIVE_PHASES.has(status.installProgress.phase) : false;

  useEffect(() => {
    if (!isInstalling) return;
    const timer = window.setInterval(() => {
      void loadStatus(true);
    }, 1200);
    return () => window.clearInterval(timer);
  }, [isInstalling, loadStatus]);

  const handleInstall = async () => {
    if (busy || !status) return;
    setBusy(true);
    try {
      await api.startOllamaInstall(allowLowRamOverride);
      toast.info(t("ollamaSetup.installStartedToast"));
      await loadStatus(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    try {
      await api.cancelOllamaInstall();
      toast.info(t("ollamaSetup.installCancelledToast"));
      await loadStatus(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyLinuxCmd = async () => {
    try {
      await navigator.clipboard.writeText(LINUX_INSTALL_CMD);
      toast.success(t("ollamaSetup.cmdCopiedToast"));
    } catch {
      toast.info(LINUX_INSTALL_CMD);
    }
  };

  const switchPresetById = (presetId: string) => {
    const found = AI_PRESETS.find((p) => p.id === presetId);
    if (found) onSelectPreset(found);
  };

  if (loading) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-950/40">
        {t("ollamaSetup.checkingHardware")}
      </div>
    );
  }

  if (error || !status) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
        <span>{error ?? t("common.loadError")}</span>
        <button
          type="button"
          onClick={() => void loadStatus(false)}
          className="rounded-lg bg-rose-600 px-3 py-1 font-semibold text-white"
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-slate-50/80 p-4 dark:border-slate-800 dark:bg-slate-950/50">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Cpu className="h-4 w-4 text-brand-600 dark:text-brand-400" />
          <h3 className="text-sm font-semibold">{t("ollamaSetup.title")}</h3>
        </div>
        <button
          type="button"
          onClick={() => void loadStatus(false)}
          className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {t("ollamaSetup.recheckBtn")}
        </button>
      </div>

      {/* Hardware diagnostics pills */}
      <div className="flex flex-wrap gap-2 text-xs">
        <span
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium ${
            status.ramEligible
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
              : "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-200"
          }`}
        >
          <Cpu className="h-3.5 w-3.5" />
          {t("ollamaSetup.ramBadge", { total: status.totalRamGb, free: status.freeRamGb })}
        </span>
        {status.freeDiskGb !== null && (
          <span
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium ${
              status.diskEligible || status.baseModelInstalled
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
                : "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-200"
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            {t("ollamaSetup.diskBadge", { free: status.freeDiskGb })}
          </span>
        )}
        <span
          className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium ${
            status.ollamaRunning
              ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200"
              : "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
          }`}
        >
          {status.ollamaRunning
            ? t("ollamaSetup.ollamaOnlineBadge", { version: status.ollamaVersion ?? "OK" })
            : t("ollamaSetup.ollamaOfflineBadge")}
        </span>
      </div>

      {/* Case 1: Low RAM warning (< 16 GB class) */}
      {!status.ramEligible && (
        <div className="space-y-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-100">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
            <div className="space-y-1">
              <p className="font-semibold">
                {t("ollamaSetup.lowRamTitle", { ram: status.totalRamGb })}
              </p>
              <p>{t("ollamaSetup.lowRamExplanation")}</p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => switchPresetById("cli-antigravity")}
              className="rounded-lg bg-brand-600 px-3 py-1.5 font-semibold text-white hover:bg-brand-700"
            >
              {t("ollamaSetup.switchToCliBtn")}
            </button>
            <button
              type="button"
              onClick={() => switchPresetById("google")}
              className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-700 dark:bg-slate-900 dark:text-amber-200"
            >
              {t("ollamaSetup.switchToGeminiApiBtn")}
            </button>
          </div>
          <label className="flex items-center gap-2 pt-1 text-[11px] opacity-80">
            <input
              type="checkbox"
              checked={allowLowRamOverride}
              onChange={(e) => setAllowLowRamOverride(e.target.checked)}
            />
            <span>{t("ollamaSetup.lowRamOverrideLabel")}</span>
          </label>
        </div>
      )}

      {/* Case 2: Ollama engine NOT detected -> embedded offline Windows/Linux guide + optional web docs */}
      {!status.ollamaRunning && (
        <div className="space-y-3 rounded-xl border border-brand-200 bg-white p-3.5 text-xs dark:border-brand-900/50 dark:bg-slate-900">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
            <div className="space-y-1">
              <p className="font-semibold text-slate-900 dark:text-slate-100">
                {t("ollamaSetup.notInstalledTitle")}
              </p>
              <p className="text-slate-600 dark:text-slate-300">
                {t("ollamaSetup.notInstalledBody")}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowOfflineGuide((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <BookOpen className="h-3.5 w-3.5" />
              {t("ollamaSetup.openDocsGuideBtn")}
            </button>
            {status.docsInstallUrl && (
              <a
                href={status.docsInstallUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xl border border-brand-300 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:border-brand-800 dark:text-brand-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {t("ollamaSetup.openWebDocsLink")}
              </a>
            )}
            <button
              type="button"
              onClick={() => void loadStatus(false)}
              className="rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              {t("ollamaSetup.installedRecheckBtn")}
            </button>
          </div>

          {showOfflineGuide && (
            <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {t("ollamaSetup.guideModalTitle")}
                </span>
                <button
                  type="button"
                  aria-label={t("common.cancel")}
                  onClick={() => setShowOfflineGuide(false)}
                  className="rounded-lg p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <h4 className="font-semibold">{t("ollamaSetup.guideWinTitle")}</h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    {t("ollamaSetup.guideWinSteps")}
                  </p>
                  <a
                    href={WINDOWS_DOWNLOAD_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-700"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {t("ollamaSetup.guideWinDownloadBtn")}
                  </a>
                </div>
                <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
                  <h4 className="font-semibold">{t("ollamaSetup.guideLinuxTitle")}</h4>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    {t("ollamaSetup.guideLinuxSteps")}
                  </p>
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-100 px-2.5 py-1.5 font-mono text-[11px] dark:bg-slate-950">
                    <code className="truncate">{LINUX_INSTALL_CMD}</code>
                    <button
                      type="button"
                      onClick={() => void handleCopyLinuxCmd()}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md bg-white px-2 py-0.5 text-[10px] font-sans font-semibold shadow-2xs hover:bg-slate-50 dark:bg-slate-800"
                    >
                      <Copy className="h-3 w-3" />
                      {t("ollamaSetup.copyCmdBtn")}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Case 3: Ollama running -> 1-click install & calibrate Qwen3 8B */}
      {status.ollamaRunning && (
        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3.5 text-xs dark:border-slate-800 dark:bg-slate-900">
          {status.calibratedModelInstalled ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-4 w-4" />
                <span className="font-semibold">
                  {t("ollamaSetup.calibratedReadyTitle", { model: status.calibratedModelName })}
                </span>
              </div>
              <button
                type="button"
                disabled={busy || isInstalling}
                onClick={() => void handleInstall()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t("ollamaSetup.recalibrateBtn")}
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <p className="text-slate-700 dark:text-slate-300">
                {status.baseModelInstalled
                  ? t("ollamaSetup.baseAlreadyDownloadedHint", {
                      base: status.baseModelName,
                      calibrated: status.calibratedModelName,
                    })
                  : t("ollamaSetup.readyToInstallHint", {
                      base: status.baseModelName,
                      calibrated: status.calibratedModelName,
                    })}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    busy ||
                    isInstalling ||
                    (!status.ramEligible && !allowLowRamOverride) ||
                    (!status.diskEligible && !status.baseModelInstalled)
                  }
                  onClick={() => void handleInstall()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  {status.baseModelInstalled
                    ? t("ollamaSetup.calibrateNowBtn")
                    : t("ollamaSetup.installAndCalibrateBtn")}
                </button>
                {isInstalling && (
                  <button
                    type="button"
                    onClick={() => void handleCancel()}
                    className="inline-flex items-center gap-1 rounded-xl border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:text-rose-300"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {t("common.cancel")}
                  </button>
                )}
              </div>
            </div>
          )}

          {(isInstalling ||
            status.installProgress.phase === "error" ||
            status.installProgress.phase === "ready") && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  {status.installProgress.message}
                </span>
                <span className="font-mono font-semibold">{status.installProgress.percent}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div
                  className={`h-full rounded-full transition-all ${
                    status.installProgress.phase === "error"
                      ? "bg-rose-600"
                      : status.installProgress.phase === "ready"
                        ? "bg-emerald-600"
                        : "bg-brand-600"
                  }`}
                  style={{ width: `${status.installProgress.percent}%` }}
                />
              </div>
              {status.installProgress.error && (
                <p className="text-[11px] text-rose-600 dark:text-rose-400">
                  {status.installProgress.error}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
