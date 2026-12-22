import { useCallback, useEffect, useState } from "react";
import { Check, MessageSquareText, Pencil, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { PendingDraft, PendingDraftStatus } from "@newrome/shared";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";

export function CopilotPage({
  api,
  refreshTick = 0,
  onChanged,
}: {
  api: ApiClient;
  refreshTick?: number;
  onChanged: () => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [filter, setFilter] = useState<PendingDraftStatus>("pending");
  const [drafts, setDrafts] = useState<PendingDraft[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editedText, setEditedText] = useState("");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const items = await api.listDrafts(filter);
    setDrafts(items);
  }, [api, filter]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const handleApprove = async (id: string, text?: string) => {
    setError(null);
    try {
      await api.approveDraft(id, text);
      setEditingId(null);
      await load();
      onChanged();
      toast.success(t("copilot.approvedToast"));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
    }
  };

  const handleReject = async (id: string) => {
    try {
      await api.rejectDraft(id);
      await load();
      onChanged();
      toast.info(t("copilot.rejectedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{t("copilot.title")}</h1>
        <div className="flex gap-2">
          {(["pending", "approved", "rejected"] as PendingDraftStatus[]).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className={`rounded-xl px-3.5 py-1.5 text-sm font-medium transition ${
                filter === status
                  ? "bg-brand-600 text-white"
                  : "border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
              }`}
            >
              {t(`copilot.${status}`)}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}

      {drafts.length === 0 ? (
        <EmptyState
          icon={MessageSquareText}
          title={t("common.empty")}
          description={t("copilot.emptyDescription")}
        />
      ) : (
        <div className="space-y-3">
          {drafts.map((draft) => {
            const isEditing = editingId === draft.id;
            return (
              <div
                key={draft.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="font-mono">
                    #{draft.approvalCode} · <strong className="uppercase">{draft.channel}</strong> ·{" "}
                    {draft.contactName ?? draft.contactAddress}
                    {draft.subject ? ` · ${draft.subject}` : ""}
                  </span>
                  <span>
                    {t("copilot.confidence")}:{" "}
                    <strong className="tabular-nums">{Math.round(draft.confidence * 100)}%</strong>
                  </span>
                </div>

                {draft.incomingText && (
                  <div className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
                    <p className="mb-1 text-xs font-semibold text-slate-500">
                      {t("copilot.incoming")}
                    </p>
                    <p className="whitespace-pre-wrap">{draft.incomingText}</p>
                  </div>
                )}

                <div className="text-sm">
                  <p className="mb-1 text-xs font-semibold text-slate-500">
                    {t("copilot.suggestion")}
                  </p>
                  {isEditing ? (
                    <div className="space-y-1">
                      <textarea
                        className="w-full rounded-xl border border-slate-300 bg-transparent p-2.5 text-sm dark:border-slate-700"
                        rows={4}
                        value={editedText}
                        onChange={(e) => setEditedText(e.target.value)}
                        onKeyDown={(e) => {
                          if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                            e.preventDefault();
                            void handleApprove(draft.id, editedText);
                          }
                        }}
                      />
                      <p className="text-[11px] text-slate-500">{t("copilot.shortcutHint")}</p>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">
                      {draft.editedReply ?? draft.suggestedReply}
                    </p>
                  )}
                </div>

                <p className="text-xs text-slate-500">
                  <strong>{t("copilot.reason")}:</strong> {draft.reason}
                </p>

                {draft.status === "pending" && (
                  <div className="flex flex-wrap gap-2">
                    {isEditing ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleApprove(draft.id, editedText)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {t("common.send")}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-xl border border-slate-300 px-3 py-1.5 text-xs dark:border-slate-700"
                        >
                          {t("common.cancel")}
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleApprove(draft.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {t("copilot.approveSend")}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(draft.id);
                            setEditedText(draft.suggestedReply);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {t("copilot.editSend")}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleReject(draft.id)}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                        >
                          <X className="h-3.5 w-3.5" />
                          {t("copilot.discard")}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
