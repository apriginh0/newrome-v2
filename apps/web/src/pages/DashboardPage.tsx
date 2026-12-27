import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, CheckCircle2, Play, Send, ShieldAlert, Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  hasPermissionLevel,
  type AIAuditSummary,
  type AppSettings,
  type CaseReminder,
  type DjenSyncStatus,
} from "@newrome/shared";
import { ConfirmModal } from "../components/ConfirmModal";
import { OnboardingCard } from "../components/OnboardingCard";
import type { PageId } from "../components/Sidebar";
import { StatusBadge } from "../components/StatusBadge";
import { useToast } from "../components/ToastProvider";
import type { ApiClient, ServerStatus } from "../lib/api";
import { isCivilDateOverdue } from "../lib/format";

interface DashboardPageProps {
  api: ApiClient;
  status: ServerStatus;
  qrDataUrl: string | null;
  auditTick?: number;
  onNavigate?: (page: PageId) => void;
  onRefreshStatus: () => void;
}

type SimMessage =
  | { role: "user"; text: string }
  | {
      role: "ai";
      action: string;
      confidence: number;
      replyText: string | null;
      reason: string;
      guardrailBlocked: boolean;
      error?: string;
    };

const ACTION_BADGE_MAP: Record<string, string> = {
  reply: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  draft: "bg-brand-100 text-brand-800 dark:bg-brand-950/60 dark:text-brand-300",
  escalate: "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300",
  ignore: "bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200",
  error: "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300",
};

export function DashboardPage({
  api,
  status,
  qrDataUrl,
  auditTick = 0,
  onNavigate,
  onRefreshStatus,
}: DashboardPageProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [summary, setSummary] = useState<AIAuditSummary | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [guidelinesCount, setGuidelinesCount] = useState(0);
  const [djenStatus, setDjenStatus] = useState<DjenSyncStatus | null>(null);
  const [upcomingReminders, setUpcomingReminders] = useState<CaseReminder[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<SimMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const isAdmin = !status.currentUser || status.currentUser.permissionLevel === "level_4";
  const canUseTestChat =
    !status.currentUser || hasPermissionLevel(status.currentUser.permissionLevel, "level_3");

  const loadDashboardData = useCallback(async () => {
    const [nextSummary, nextSettings, nextGuidelines, nextDjen, nextReminders] = await Promise.all([
      api.getAuditSummary().catch(() => null),
      isAdmin ? api.getSettings().catch(() => null) : Promise.resolve(null),
      api.listGuidelines().catch(() => []),
      typeof api.getDjenStatus === "function"
        ? api.getDjenStatus().catch(() => null)
        : Promise.resolve(null),
      typeof api.listUpcomingReminders === "function"
        ? api.listUpcomingReminders(14).catch(() => [])
        : Promise.resolve([]),
    ]);
    setSummary(nextSummary);
    setSettings(nextSettings);
    setGuidelinesCount(nextGuidelines.length);
    setDjenStatus(nextDjen);
    setUpcomingReminders(Array.isArray(nextReminders) ? nextReminders : []);
  }, [api, isAdmin]);

  useEffect(() => {
    void loadDashboardData();
  }, [loadDashboardData, auditTick]);

  const handleToggleChannel = async (channel: "email" | "whatsapp") => {
    const isRunning = status.channels[channel].status !== "stopped";
    try {
      if (isRunning) {
        await api.stopChannel(channel);
        toast.info(t("dashboard.channelStopped"));
      } else {
        await api.startChannel(channel);
        toast.success(t("dashboard.channelStarted"));
      }
      onRefreshStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLogoutWhatsApp = async () => {
    setConfirmLogout(false);
    try {
      await api.logoutWhatsApp();
      toast.info(t("dashboard.whatsappLoggedOut"));
      onRefreshStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleChat = async (e: FormEvent) => {
    e.preventDefault();
    const text = chatInput.trim();
    if (!text) return;
    setChatInput("");
    setChatMessages((prev) => [...prev, { role: "user", text }]);
    setBusy(true);
    try {
      const res = await api.testChat(text);
      setChatMessages((prev) => [
        ...prev,
        {
          role: "ai",
          action: res.decision.action,
          confidence: res.decision.confidence,
          replyText: res.decision.replyText,
          reason: res.decision.reason,
          guardrailBlocked: res.guardrailBlocked,
        },
      ]);
      const nextSummary = await api.getAuditSummary();
      setSummary(nextSummary);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setChatMessages((prev) => [
        ...prev,
        {
          role: "ai",
          action: "error",
          confidence: 0,
          replyText: null,
          reason: msg,
          guardrailBlocked: false,
          error: msg,
        },
      ]);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{t("dashboard.title")}</h1>
        <span className="rounded-xl border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          {t("dashboard.modeLabel")}:{" "}
          <strong className="ml-1 font-semibold text-brand-600 uppercase dark:text-brand-400">
            {status.mode}
          </strong>
        </span>
      </div>

      {isAdmin && (
        <OnboardingCard
          api={api}
          settings={settings}
          status={status}
          guidelinesCount={guidelinesCount}
          summary={summary}
          onNavigate={onNavigate}
          onSamplesLoaded={() => void loadDashboardData()}
        />
      )}

      {/* Daily Trust Strip ("Posso confiar hoje?") */}
      {(() => {
        const overdueCount = upcomingReminders.filter(
          (r) => !r.completed && isCivilDateOverdue(r.dueAt),
        ).length;
        const locale = i18n.language.startsWith("en") ? "en-US" : "pt-BR";
        return (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t("dashboard.healthTitle")}</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
              <span>
                <strong>{t("dashboard.healthDjen")}:</strong>{" "}
                {djenStatus?.lastSyncAt
                  ? new Date(djenStatus.lastSyncAt).toLocaleString(locale)
                  : t("cases.djenNeverSynced")}
                {djenStatus?.lastOk === false && (
                  <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                    !
                  </span>
                )}
              </span>
              <button
                type="button"
                onClick={() => onNavigate?.("cases")}
                className="hover:underline"
              >
                <strong>{t("dashboard.healthDeadlines")}:</strong> {upcomingReminders.length}
                {overdueCount > 0 && (
                  <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold text-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
                    {t("dashboard.healthOverdue", { count: overdueCount })}
                  </span>
                )}
              </button>
              {(() => {
                const lastBackup = status.lastBackupExportedAt ?? null;
                const backupAgeDays = lastBackup
                  ? Math.floor((Date.now() - new Date(lastBackup).getTime()) / 86_400_000)
                  : null;
                const isStale = backupAgeDays === null || backupAgeDays > 7;
                return (
                  <button
                    type="button"
                    onClick={() => isAdmin && onNavigate?.("settings")}
                    className={isAdmin ? "hover:underline" : "cursor-default"}
                  >
                    <strong>{t("dashboard.healthBackup")}:</strong>{" "}
                    {lastBackup
                      ? new Date(lastBackup).toLocaleDateString(locale)
                      : t("dashboard.healthBackupNever")}
                    {isStale && (
                      <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
                        {backupAgeDays === null
                          ? "!"
                          : t("dashboard.healthBackupDaysAgo", { days: backupAgeDays })}
                      </span>
                    )}
                  </button>
                );
              })()}
            </div>
          </section>
        );
      })()}

      {/* Metrics & ROI */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">{t("dashboard.autoResolved")}</p>
          <p className="mt-1.5 text-2xl font-bold text-emerald-600 tabular-nums dark:text-emerald-400">
            {(summary?.autoRepliedCount ?? 0) + (summary?.copilotApprovedCount ?? 0)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">{t("dashboard.timeSaved")}</p>
          <p className="mt-1.5 text-2xl font-bold text-brand-600 tabular-nums dark:text-brand-400">
            {(summary?.estimatedMinutesSaved ?? 0) >= 60
              ? `${((summary?.estimatedMinutesSaved ?? 0) / 60).toFixed(1)} ${t("dashboard.hoursShort")}`
              : `${summary?.estimatedMinutesSaved ?? 0} ${t("dashboard.minutesShort")}`}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">{t("dashboard.pendingDrafts")}</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums">{status.pendingDraftsCount}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">{t("dashboard.totalCalls")}</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums">{summary?.totalCalls ?? 0}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">{t("dashboard.estimatedCost")}</p>
          <p className="mt-1.5 font-mono text-2xl font-bold tabular-nums">
            ${(summary?.totalEstimatedCostUsd ?? 0).toFixed(4)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs font-medium text-slate-500">{t("dashboard.guardrailBlocks")}</p>
          <p className="mt-1.5 text-2xl font-bold tabular-nums">{summary?.guardrailBlocks ?? 0}</p>
        </div>
      </div>

      {/* Channels */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("dashboard.emailChannel")}</h2>
            <StatusBadge status={status.channels.email.status} />
          </div>
          {status.channels.email.lastError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {status.channels.email.lastError}
            </p>
          )}
          {isAdmin && (
            <button
              type="button"
              onClick={() => void handleToggleChannel("email")}
              className="inline-flex items-center gap-2 rounded-xl bg-brand-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              {status.channels.email.status === "stopped" ? (
                <>
                  <Play className="h-4 w-4" />
                  {t("dashboard.start")}
                </>
              ) : (
                <>
                  <Square className="h-4 w-4" />
                  {t("dashboard.stop")}
                </>
              )}
            </button>
          )}
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("dashboard.whatsappChannel")}</h2>
            <StatusBadge status={status.channels.whatsapp.status} />
          </div>
          {isAdmin && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{t("dashboard.dedicatedNumberWarning")}</span>
            </div>
          )}
          {status.channels.whatsapp.lastError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {status.channels.whatsapp.lastError}
            </p>
          )}
          {isAdmin && qrDataUrl && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <img src={qrDataUrl} alt="WhatsApp QR Code" className="h-48 w-48 rounded-lg" />
              <p className="text-xs text-slate-500">{t("dashboard.scanQr")}</p>
            </div>
          )}
          {isAdmin && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleToggleChannel("whatsapp")}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
              >
                {status.channels.whatsapp.status === "stopped" ? (
                  <>
                    <Play className="h-4 w-4" />
                    {t("dashboard.start")}
                  </>
                ) : (
                  <>
                    <Square className="h-4 w-4" />
                    {t("dashboard.stop")}
                  </>
                )}
              </button>
              {status.channels.whatsapp.status !== "stopped" && (
                <button
                  type="button"
                  onClick={() => setConfirmLogout(true)}
                  className="rounded-xl border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                >
                  {t("dashboard.logout")}
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Test Chat Simulator */}
      {canUseTestChat && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="mb-3 font-semibold">{t("dashboard.testChatTitle")}</h2>
          <div className="mb-3 h-64 space-y-3 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 text-sm dark:border-slate-800 dark:bg-slate-950/40">
            {chatMessages.length === 0 ? (
              <p className="text-slate-400">{t("common.empty")}</p>
            ) : (
              chatMessages.map((msg, idx) =>
                msg.role === "user" ? (
                  <div
                    key={idx}
                    className="ml-auto max-w-[80%] rounded-2xl bg-brand-600 px-3.5 py-2 text-white"
                  >
                    {msg.text}
                  </div>
                ) : (
                  <div
                    key={idx}
                    className="mr-auto max-w-[88%] space-y-2 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-semibold uppercase ${
                          ACTION_BADGE_MAP[msg.action] ?? ACTION_BADGE_MAP["ignore"]
                        }`}
                      >
                        {msg.action}
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {t("copilot.confidence")}: {Math.round(msg.confidence * 100)}%
                      </span>
                      {msg.guardrailBlocked && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 font-semibold text-red-700 dark:bg-red-950 dark:text-red-300">
                          <ShieldAlert className="h-3 w-3" />
                          {t("audit.guardrail")}
                        </span>
                      )}
                    </div>
                    {msg.replyText && (
                      <p className="whitespace-pre-wrap text-slate-900 dark:text-slate-100">
                        {msg.replyText}
                      </p>
                    )}
                    <p className="text-xs text-slate-500">
                      <strong>{t("copilot.reason")}:</strong> {msg.reason}
                    </p>
                  </div>
                ),
              )
            )}
          </div>
          <form onSubmit={handleChat} className="flex gap-2">
            <input
              className="flex-1 rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 text-sm dark:border-slate-700"
              placeholder={t("dashboard.testChatPlaceholder")}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
            />
            <button
              type="submit"
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {t("dashboard.testChatAsk")}
            </button>
          </form>
        </div>
      )}

      <ConfirmModal
        open={confirmLogout}
        title={t("confirm.logoutWhatsAppTitle")}
        message={t("confirm.logoutWhatsAppMessage")}
        confirmLabel={t("dashboard.logout")}
        onConfirm={() => void handleLogoutWhatsApp()}
        onCancel={() => setConfirmLogout(false)}
      />
    </div>
  );
}
