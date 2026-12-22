import { useCallback, useEffect, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  MessageSquareText,
  Pencil,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Message, PendingDraft, PendingDraftStatus } from "@newrome/shared";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";
import { formatContactAddress, formatMessageTime } from "../lib/format";

function confidenceBadgeClass(draft: PendingDraft): string {
  if (draft.action === "escalate" || draft.confidence < 0.6) {
    return "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-300";
  }
  if (draft.confidence < 0.85) {
    return "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300";
  }
  return "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300";
}

export function CopilotPage({
  api,
  refreshTick = 0,
  onChanged,
  onOpenConversation,
}: {
  api: ApiClient;
  refreshTick?: number;
  onChanged: () => void;
  onOpenConversation?: (conversationId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [filter, setFilter] = useState<PendingDraftStatus>("pending");
  const [drafts, setDrafts] = useState<PendingDraft[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editedText, setEditedText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [expandedContextId, setExpandedContextId] = useState<string | null>(null);
  const [contextCache, setContextCache] = useState<Record<string, Message[]>>({});

  const load = useCallback(async () => {
    const items = await api.listDrafts(filter);
    setDrafts(items);
  }, [api, filter]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const handleToggleContext = async (draft: PendingDraft) => {
    if (expandedContextId === draft.id) {
      setExpandedContextId(null);
      return;
    }
    setExpandedContextId(draft.id);
    if (!contextCache[draft.conversationId]) {
      try {
        const msgs = await api.getConversationMessages(draft.conversationId, { limit: 6 });
        setContextCache((prev) => ({ ...prev, [draft.conversationId]: msgs }));
      } catch {
        setContextCache((prev) => ({ ...prev, [draft.conversationId]: [] }));
      }
    }
  };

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

  const locale = i18n.language.startsWith("en") ? "en-US" : "pt-BR";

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
            const isContextOpen = expandedContextId === draft.id;
            const priorMsgs = contextCache[draft.conversationId] ?? [];
            const displayContact =
              draft.contactName ??
              (draft.contactAddress
                ? formatContactAddress(draft.contactAddress, draft.channel)
                : draft.conversationId);

            return (
              <div
                key={draft.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold dark:bg-slate-800">
                      #{draft.approvalCode}
                    </span>
                    <span className="rounded-md bg-brand-50 px-2 py-0.5 font-semibold text-brand-700 uppercase dark:bg-brand-950/60 dark:text-brand-300">
                      {draft.channel}
                    </span>
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {displayContact}
                    </span>
                    {draft.subject && <span className="text-slate-500">· {draft.subject}</span>}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold tabular-nums ${confidenceBadgeClass(draft)}`}
                    >
                      {draft.action.toUpperCase()} · {Math.round(draft.confidence * 100)}%
                    </span>
                  </div>
                </div>

                {draft.incomingText && (
                  <div className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
                    <p className="mb-1 text-xs font-semibold text-slate-500">
                      {t("copilot.incoming")}
                    </p>
                    <p className="whitespace-pre-wrap">{draft.incomingText}</p>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <button
                    type="button"
                    onClick={() => void handleToggleContext(draft)}
                    className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline dark:text-brand-400"
                  >
                    {isContextOpen ? (
                      <>
                        <ChevronUp className="h-3.5 w-3.5" />
                        {t("copilot.hideContext")}
                      </>
                    ) : (
                      <>
                        <ChevronDown className="h-3.5 w-3.5" />
                        {t("copilot.viewContext")}
                      </>
                    )}
                  </button>
                  {onOpenConversation && (
                    <button
                      type="button"
                      onClick={() => onOpenConversation(draft.conversationId)}
                      className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-brand-600 dark:text-slate-400 dark:hover:text-brand-400"
                    >
                      <ExternalLink className="h-3 w-3" />
                      {t("copilot.openConversation")}
                    </button>
                  )}
                </div>

                {isContextOpen && (
                  <div className="space-y-1.5 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs dark:border-slate-800 dark:bg-slate-950/60">
                    {priorMsgs.length === 0 ? (
                      <p className="text-slate-400">{t("copilot.contextEmpty")}</p>
                    ) : (
                      priorMsgs.map((m) => (
                        <div key={m.id} className="flex items-start justify-between gap-2">
                          <span>
                            <strong
                              className={
                                m.direction === "outbound"
                                  ? "text-brand-600 dark:text-brand-400"
                                  : "text-slate-700 dark:text-slate-200"
                              }
                            >
                              {m.direction === "outbound" ? "→ " : "← "}
                            </strong>
                            {m.body}
                          </span>
                          <span className="shrink-0 text-[10px] text-slate-400">
                            {formatMessageTime(m.createdAt, locale)}
                          </span>
                        </div>
                      ))
                    )}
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
