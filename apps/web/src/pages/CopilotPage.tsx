import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  MessageSquareText,
  Paperclip,
  Pencil,
  Search,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  hasPermissionLevel,
  type Guideline,
  type Message,
  type PendingDraft,
  type PendingDraftStatus,
  type TeamUser,
} from "@newrome/shared";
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
  currentUser = null,
  onChanged,
  onOpenConversation,
}: {
  api: ApiClient;
  refreshTick?: number;
  currentUser?: TeamUser | null;
  onChanged: () => void;
  onOpenConversation?: (conversationId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const canApproveAndSend =
    !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_2");
  const [filter, setFilter] = useState<PendingDraftStatus>("pending");
  const [search, setSearch] = useState("");
  const [drafts, setDrafts] = useState<PendingDraft[]>([]);
  const [guidelinesById, setGuidelinesById] = useState<Record<string, Guideline>>({});
  const [maxReplyChars, setMaxReplyChars] = useState(1200);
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

  useEffect(() => {
    void api
      .listGuidelines()
      .then((list) => {
        if (!Array.isArray(list)) return;
        const map: Record<string, Guideline> = {};
        for (const g of list) {
          if (g && typeof g.id === "string" && typeof g.title === "string") {
            map[g.id] = g;
          }
        }
        setGuidelinesById(map);
      })
      .catch(() => {});
    void api
      .getSettings()
      .then((s) => {
        if (s?.ai?.maxReplyChars) setMaxReplyChars(s.ai.maxReplyChars);
      })
      .catch(() => {});
  }, [api]);

  const visibleDrafts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return drafts;
    return drafts.filter(
      (d) =>
        (d.contactName ?? "").toLowerCase().includes(q) ||
        (d.contactAddress ?? "").toLowerCase().includes(q) ||
        (d.incomingText ?? "").toLowerCase().includes(q) ||
        d.suggestedReply.toLowerCase().includes(q) ||
        d.approvalCode.toLowerCase().includes(q),
    );
  }, [drafts, search]);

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

  const handleSaveDraftEdit = async (id: string, text: string) => {
    setError(null);
    try {
      await api.editDraft(id, text);
      setEditingId(null);
      await load();
      onChanged();
      toast.success(t("copilot.draftSavedToast"));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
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
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{t("copilot.title")}</h1>
          <p className="mt-0.5 text-xs text-slate-500">{t("common.aiReviewNotice")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              aria-label={t("common.search")}
              className="w-48 rounded-xl border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-sm dark:border-slate-700 dark:bg-slate-900"
              placeholder={t("common.search")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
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

      {visibleDrafts.length === 0 ? (
        <EmptyState
          icon={MessageSquareText}
          title={t("common.empty")}
          description={t("copilot.emptyDescription")}
        />
      ) : (
        <div className="space-y-3">
          {visibleDrafts.map((draft) => {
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

                {draft.attachmentFileId && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-200 bg-brand-50/70 px-3 py-2 text-xs dark:border-brand-900/60 dark:bg-brand-950/30">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-brand-800 dark:text-brand-200">
                      <Paperclip className="h-3.5 w-3.5" />
                      {t("intake.copilotAttachmentBadge", {
                        filename: draft.attachmentFilename ?? "contrato.pdf",
                      })}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void api.downloadVaultFile(
                          draft.attachmentFileId!,
                          draft.attachmentFilename ?? "contrato.pdf",
                        )
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-brand-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-brand-700 hover:bg-brand-100 dark:border-brand-800 dark:bg-slate-900 dark:text-brand-300"
                    >
                      <Download className="h-3 w-3" />
                      {t("intake.previewContractBtn")}
                    </button>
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
                            if (canApproveAndSend) {
                              void handleApprove(draft.id, editedText);
                            } else {
                              void handleSaveDraftEdit(draft.id, editedText);
                            }
                          }
                        }}
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="text-slate-500">{t("copilot.shortcutHint")}</span>
                        <span
                          className={`font-mono tabular-nums ${
                            editedText.length > maxReplyChars
                              ? "font-semibold text-red-600 dark:text-red-400"
                              : "text-slate-400"
                          }`}
                        >
                          {editedText.length > maxReplyChars
                            ? t("copilot.charsLimitExceeded", {
                                count: editedText.length,
                                max: maxReplyChars,
                              })
                            : `${editedText.length} / ${maxReplyChars}`}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap">
                      {draft.editedReply ?? draft.suggestedReply}
                    </p>
                  )}
                </div>

                {draft.matchedGuidelineIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <BookOpen className="h-3 w-3" />
                      {t("copilot.guidelines")}:
                    </span>
                    {draft.matchedGuidelineIds.map((gid) => (
                      <span
                        key={gid}
                        className="rounded-md bg-brand-50 px-2 py-0.5 font-medium text-brand-700 dark:bg-brand-950/60 dark:text-brand-300"
                      >
                        {guidelinesById[gid]?.title ?? gid}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-xs text-slate-500">
                  <strong>{t("copilot.reason")}:</strong> {draft.reason}
                </p>

                {(draft.preparedByName || draft.reviewedByName) && (
                  <p className="text-[11px] text-slate-500">
                    {draft.preparedByName && (
                      <span>{t("team.preparedBy", { name: draft.preparedByName })}</span>
                    )}
                    {draft.preparedByName && draft.reviewedByName && <span> · </span>}
                    {draft.reviewedByName && (
                      <span>{t("team.reviewedBy", { name: draft.reviewedByName })}</span>
                    )}
                  </p>
                )}

                {draft.status === "pending" && (
                  <div className="flex flex-wrap gap-2">
                    {isEditing ? (
                      <>
                        {canApproveAndSend && (
                          <button
                            type="button"
                            onClick={() => void handleApprove(draft.id, editedText)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t("common.send")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleSaveDraftEdit(draft.id, editedText)}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
                        >
                          <Check className="h-3.5 w-3.5" />
                          {t("copilot.saveDraft")}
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
                        {canApproveAndSend && (
                          <button
                            type="button"
                            onClick={() => void handleApprove(draft.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5" />
                            {t("copilot.approveSend")}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(draft.id);
                            setEditedText(draft.editedReply ?? draft.suggestedReply);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                          {canApproveAndSend ? t("copilot.editSend") : t("copilot.editOnly")}
                        </button>
                        {canApproveAndSend && (
                          <button
                            type="button"
                            onClick={() => void handleReject(draft.id)}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300 dark:hover:bg-red-950/40"
                          >
                            <X className="h-3.5 w-3.5" />
                            {t("copilot.discard")}
                          </button>
                        )}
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
