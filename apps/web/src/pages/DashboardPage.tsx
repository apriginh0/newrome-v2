import { useEffect, useState, type FormEvent } from "react";
import { AlertTriangle, Play, Send, Square } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AIAuditSummary } from "@newrome/shared";
import { StatusBadge } from "../components/StatusBadge";
import type { ApiClient, ServerStatus } from "../lib/api";

interface DashboardPageProps {
  api: ApiClient;
  status: ServerStatus;
  qrDataUrl: string | null;
  onRefreshStatus: () => void;
}

export function DashboardPage({ api, status, qrDataUrl, onRefreshStatus }: DashboardPageProps) {
  const { t } = useTranslation();
  const [summary, setSummary] = useState<AIAuditSummary | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [chatMessages, setChatMessages] = useState<Array<{ role: "user" | "ai"; text: string }>>(
    [],
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void api
      .getAuditSummary()
      .then(setSummary)
      .catch(() => setSummary(null));
  }, [api]);

  const handleToggleChannel = async (channel: "email" | "whatsapp") => {
    const isRunning = status.channels[channel].status !== "stopped";
    if (isRunning) {
      await api.stopChannel(channel);
    } else {
      await api.startChannel(channel);
    }
    onRefreshStatus();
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
      setChatMessages((prev) => [
        ...prev,
        { role: "ai", text: error instanceof Error ? error.message : String(error) },
      ]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t("dashboard.title")}</h1>
        <span className="rounded-lg border border-slate-200 bg-white px-3 py-1 text-sm dark:border-slate-800 dark:bg-slate-900">
          {t("dashboard.modeLabel")}: <strong className="uppercase">{status.mode}</strong>
        </span>
      </div>

      {/* Metrics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">{t("dashboard.pendingDrafts")}</p>
          <p className="mt-1 text-2xl font-bold">{status.pendingDraftsCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">{t("dashboard.totalCalls")}</p>
          <p className="mt-1 text-2xl font-bold">{summary?.totalCalls ?? 0}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">{t("dashboard.estimatedCost")}</p>
          <p className="mt-1 text-2xl font-bold">
            ${(summary?.totalEstimatedCostUsd ?? 0).toFixed(4)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500">{t("dashboard.guardrailBlocks")}</p>
          <p className="mt-1 text-2xl font-bold">{summary?.guardrailBlocks ?? 0}</p>
        </div>
      </div>

      {/* Channels */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("dashboard.emailChannel")}</h2>
            <StatusBadge status={status.channels.email.status} />
          </div>
          {status.channels.email.lastError && (
            <p className="text-xs text-red-600">{status.channels.email.lastError}</p>
          )}
          <button
            type="button"
            onClick={() => void handleToggleChannel("email")}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-blue-700"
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

        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">{t("dashboard.whatsappChannel")}</h2>
            <StatusBadge status={status.channels.whatsapp.status} />
          </div>
          <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-2.5 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t("dashboard.dedicatedNumberWarning")}</span>
          </div>
          {qrDataUrl && (
            <div className="flex flex-col items-center gap-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
              <img src={qrDataUrl} alt="WhatsApp QR Code" className="h-48 w-48" />
              <p className="text-xs text-slate-500">{t("dashboard.scanQr")}</p>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleToggleChannel("whatsapp")}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3.5 py-2 text-sm font-medium text-white hover:bg-emerald-700"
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
                onClick={() => void api.logoutWhatsApp().then(onRefreshStatus)}
                className="rounded-lg border border-slate-300 px-3 py-2 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              >
                {t("dashboard.logout")}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Test Chat */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="mb-3 font-semibold">{t("dashboard.testChatTitle")}</h2>
        <div className="mb-3 h-56 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3 text-sm dark:border-slate-800">
          {chatMessages.length === 0 ? (
            <p className="text-slate-400">{t("common.empty")}</p>
          ) : (
            chatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-lg px-3 py-2 ${
                  msg.role === "user"
                    ? "ml-auto max-w-[80%] bg-blue-600 text-white"
                    : "mr-auto max-w-[80%] bg-slate-100 dark:bg-slate-800"
                }`}
              >
                {msg.text}
              </div>
            ))
          )}
        </div>
        <form onSubmit={handleChat} className="flex gap-2">
          <input
            className="flex-1 rounded-lg border border-slate-300 bg-transparent px-3 py-2 text-sm outline-none focus:border-blue-500 dark:border-slate-700"
            placeholder={t("dashboard.testChatPlaceholder")}
            value={chatInput}
            onChange={(e) => setChatInput(e.target.value)}
          />
          <button
            type="submit"
            disabled={busy}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {t("dashboard.testChatAsk")}
          </button>
        </form>
      </div>
    </div>
  );
}
