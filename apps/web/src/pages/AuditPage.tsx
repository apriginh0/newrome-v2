import { useEffect, useState } from "react";
import { ShieldAlert } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AIAuditLog } from "@newrome/shared";
import { EmptyState } from "../components/EmptyState";
import type { ApiClient } from "../lib/api";

export function AuditPage({ api, refreshTick = 0 }: { api: ApiClient; refreshTick?: number }) {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<AIAuditLog[]>([]);

  useEffect(() => {
    void api.listAudit().then(setLogs);
  }, [api, refreshTick]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold tracking-tight">{t("audit.title")}</h1>
      {logs.length === 0 ? (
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
                <th className="px-4 py-3">{t("audit.mode")}</th>
                <th className="px-4 py-3">{t("audit.action")}</th>
                <th className="px-4 py-3">{t("audit.model")}</th>
                <th className="px-4 py-3">{t("audit.tokens")}</th>
                <th className="px-4 py-3">{t("audit.cost")}</th>
                <th className="px-4 py-3">{t("copilot.reason")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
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
                  <td className="max-w-md px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {log.reason}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
