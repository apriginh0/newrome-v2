import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AIAuditLog } from "@newrome/shared";
import type { ApiClient } from "../lib/api";

export function AuditPage({ api }: { api: ApiClient }) {
  const { t } = useTranslation();
  const [logs, setLogs] = useState<AIAuditLog[]>([]);

  useEffect(() => {
    void api.listAudit().then(setLogs);
  }, [api]);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">{t("audit.title")}</h1>
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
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
            {logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                  {t("common.empty")}
                </td>
              </tr>
            ) : (
              logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-4 py-3 text-xs uppercase">{log.mode}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium">{log.action}</span>
                    {log.guardrailBlocked && (
                      <span className="ml-2 rounded bg-red-100 px-1.5 py-0.5 text-xs text-red-700 dark:bg-red-950 dark:text-red-300">
                        {t("audit.guardrail")}
                      </span>
                    )}
                    {log.piiMasked && (
                      <span className="ml-2 rounded bg-blue-100 px-1.5 py-0.5 text-xs text-blue-700 dark:bg-blue-950 dark:text-blue-300">
                        {t("audit.piiMasked")}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {log.provider}/{log.model}
                  </td>
                  <td className="px-4 py-3 text-xs">{log.inputTokens + log.outputTokens}</td>
                  <td className="px-4 py-3 text-xs">${log.estimatedCostUsd.toFixed(5)}</td>
                  <td className="max-w-md px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
                    {log.reason}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
