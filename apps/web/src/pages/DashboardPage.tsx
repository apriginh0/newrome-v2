import { useCallback, useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Play, Send, Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AIAuditSummary, AppSettings } from "@newrome/shared";
import { ConfirmModal } from "../components/ConfirmModal";
import { OnboardingCard } from "../components/OnboardingCard";
import type { PageId } from "../components/Sidebar";
import { StatusBadge } from "../components/StatusBadge";
import { useToast } from "../components/ToastProvider";
import type { ApiClient, ServerStatus } from "../lib/api";

interface DashboardPageProps {
  api: ApiClient;
  status: ServerStatus;
  qrDataUrl: string | null;
  auditTick?: number;
  onNavigate?: (page: PageId) => void;
  onRefreshStatus: () => void;
}

export function DashboardPage({
  api,
  status,
  qrDataUrl,
  auditTick = 0,
  onNavigate,
  onRefreshStatus,
}: DashboardPageProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [summary, setSummary] = useState<AIAuditSummary | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [guidelinesCount, setGuidelinesCount] = useState(0);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<Array<{ role: "user" | "ai"; text: string }>>(
    [],
  );
  const [busy, setBusy] = useState(false);
  const [confirmLogout, setConfirmLogout] = useState(false);

  const loadDashboardData = useCallback(async () => {
    const [nextSummary, nextSettings, nextGuidelines] = await Promise.all([
      api.getAuditSummary().catch(() => null),
      api.getSettings().catch(() => null),
      api.listGuidelines().catch(() => []),
    ]);
    setSummary(nextSummary);
    setSettings(nextSettings);
    setGuidelinesCount(nextGuidelines.length);
  }, [api]);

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
      const reply = res.decision.replyText
        ? `[${res.decision.action} | ${Math.round(res.decision.confidence * 100)}%] ${res.decision.replyText}`
        : `[${res.decision.action} | ${Math.round(res.decision.confidence * 100)}%] ${res.decision.reason}`;
      setChatMessages((prev) => [...prev, { role: "ai", text: reply }]);
      const nextSummary = await api.getAuditSummary();
      setSummary(nextSummary);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      setChatMessages((prev) => [...prev, { role: "ai", text: msg }]);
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

      <OnboardingCard
        api={api}
        settings={settings}
        status={status}
        guidelinesCount={guidelinesCount}
        summary={summary}
        onNavigate={onNavigate}
        onSamplesLoaded={() => void loadDashboardData()}
      />

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
        </div>

        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("dashboard.whatsappChannel")}</h2>
            <StatusBadge status={status.channels.whatsapp.status} />
          </div>
          <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t("dashboard.dedicatedNumberWarning")}</span>
          </div>
          {status.channels.whatsapp.lastError && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {status.channels.whatsapp.lastError}
            </p>
          )}
          {qrDataUrl && (
            <div className="flex flex-col items-center gap-2 rounded-xl border border-slate-200 p-3 dark:border-slate-800">
              <img src={qrDataUrl} alt="WhatsApp QR Code" className="h-48 w-48 rounded-lg" />
              <p className="text-xs text-slate-500">{t("dashboard.scanQr")}</p>
            </div>
          )}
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
        </div>
      </div>

      {/* Test Chat */}
      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 font-semibold">{t("dashboard.testChatTitle")}</h2>
        <div className="mb-3 h-56 space-y-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/50 p-3 text-sm dark:border-slate-800 dark:bg-slate-950/40">
          {chatMessages.length === 0 ? (
            <p className="text-slate-400">{t("common.empty")}</p>
          ) : (
            chatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-xl px-3.5 py-2 ${
                  msg.role === "user"
                    ? "ml-auto max-w-[80%] bg-brand-600 text-white"
                    : "mr-auto max-w-[80%] bg-white shadow-2xs dark:bg-slate-800"
                }`}
              >
                {msg.text}
              </div>
            ))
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
