import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Download, ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AIAuditLog, AIDecisionAction } from "@newrome/shared";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";
import { formatMessageTime } from "../lib/format";

export function AuditPage({ api, refreshTick = 0 }: { api: ApiClient; refreshTick?: number }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [logs, setLogs] = useState<AIAuditLog[]>([]);
  const [actionFilter, setActionFilter] = useState<"all" | AIDecisionAction>("all");
  const [onlyGuardrails, setOnlyGuardrails] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useEffect(() => {
    void api.listAudit().then(setLogs);
  }, [api, refreshTick]);

  const filtered = useMemo(
    () =>
      logs.filter((log) => {
        if (actionFilter !== "all" && log.action !== actionFilter) return false;
        if (onlyGuardrails && !log.guardrailBlocked) return false;
        return true;
      }),
    [logs, actionFilter, onlyGuardrails],
  );

  const handleExportCsv = async () => {
    try {
      const csv = await api.exportAuditCsv();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `newrome-audit-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t("audit.exportedCsv"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const locale = i18n.language.startsWith("en") ? "en-US" : "pt-BR";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">{t("audit.title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t("audit.action")}
            className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value as "all" | AIDecisionAction)}
          >
            <option value="all">{t("audit.allActions")}</option>
            <option value="reply">reply</option>
            <option value="draft">draft</option>
            <option value="escalate">escalate</option>
            <option value="ignore">ignore</option>
          </select>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium dark:border-slate-700 dark:bg-slate-900">
            <input
              type="checkbox"
              checked={onlyGuardrails}
              onChange={(e) => setOnlyGuardrails(e.target.checked)}
            />
            {t("audit.onlyGuardrails")}
          </label>
          <button
            type="button"
            onClick={() => void handleExportCsv()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            {t("audit.exportCsv")}
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ShieldAlert}
          title={t("common.empty")}
          description={t("audit.emptyDescription")}
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800">
              <tr>
                <th className="px-4 py-3">{t("audit.date")}</th>
                <th className="px-4 py-3">{t("audit.mode")}</th>
                <th className="px-4 py-3">{t("audit.action")}</th>
                <th className="px-4 py-3">{t("audit.model")}</th>
                <th className="px-4 py-3">{t("audit.tokens")}</th>
                <th className="px-4 py-3">{t("audit.cost")}</th>
                <th className="px-4 py-3">{t("copilot.reason")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filtered.map((log) => {
                const isExpanded = expandedId === log.id;
                return (
                  <tr
                    key={log.id}
                    className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-500">
                      {formatMessageTime(log.createdAt, locale)}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium uppercase">{log.mode}</td>
                    <td className="px-4 py-3">
                      <span className="font-medium">{log.action}</span>
                      {log.guardrailBlocked && (
                        <span className="ml-2 rounded-md bg-red-100 px-1.5 py-0.5 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
                          {t("audit.guardrail")}
                        </span>
                      )}
                      {log.piiMasked && (
                        <span className="ml-2 rounded-md bg-brand-100 px-1.5 py-0.5 text-xs text-brand-700 dark:bg-brand-950 dark:text-brand-300">
                          {t("audit.piiMasked")}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">
                      {log.provider}/{log.model}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {log.inputTokens + log.outputTokens}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      ${log.estimatedCostUsd.toFixed(5)}
                    </td>
                    <td className="max-w-md space-y-1.5 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                      <p>{log.reason}</p>
                      {log.simulatedReply && (
                        <div>
                          <button
                            type="button"
                            onClick={() => setExpandedId(isExpanded ? null : log.id)}
                            className="inline-flex items-center gap-1 font-semibold text-brand-600 hover:underline dark:text-brand-400"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="h-3.5 w-3.5" />
                                {t("audit.hideSimulatedReply")}
                              </>
                            ) : (
                              <>
                                <ChevronDown className="h-3.5 w-3.5" />
                                {t("audit.viewSimulatedReply")}
                              </>
                            )}
                          </button>
                          {isExpanded && (
                            <div className="mt-1.5 rounded-xl bg-slate-100 p-2.5 whitespace-pre-wrap text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                              {log.simulatedReply}
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
