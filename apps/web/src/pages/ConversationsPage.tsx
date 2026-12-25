import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Ban,
  Bot,
  Check,
  Clock,
  Inbox,
  Loader2,
  PauseCircle,
  PlayCircle,
  Search,
  Send,
  Sparkles,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Conversation, DeliveryStatus, Message } from "@newrome/shared";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";
import { formatContactAddress, formatMessageTime, formatRelativeTime } from "../lib/format";

const DELIVERY_STYLE: Record<DeliveryStatus, { className: string; icon: typeof Check }> = {
  queued: { className: "bg-white/20 text-white", icon: Clock },
  sending: { className: "bg-amber-400/25 text-amber-100", icon: Loader2 },
  sent: { className: "bg-emerald-400/25 text-emerald-100", icon: Check },
  failed: { className: "bg-red-500/80 text-white", icon: AlertCircle },
  cancelled: { className: "bg-slate-900/50 text-slate-200", icon: Ban },
};

function getOutboundOrigin(
  sender: string,
  t: (key: string) => string,
): { label: string; icon: typeof Bot } {
  if (sender === "human-manual" || sender === "human") {
    return { label: t("conversations.senderManual"), icon: UserCheck };
  }
  if (sender === "human-approved") {
    return { label: t("conversations.senderCopilot"), icon: Sparkles };
  }
  return { label: t("conversations.senderAi"), icon: Bot };
}

export function ConversationsPage({
  api,
  refreshTick = 0,
  initialConversationId = null,
}: {
  api: ApiClient;
  refreshTick?: number;
  initialConversationId?: string | null;
}) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [channelFilter, setChannelFilter] = useState<"all" | "email" | "whatsapp">("all");
  const [search, setSearch] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(initialConversationId);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasMoreOlder, setHasMoreOlder] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);
  const [creatingLead, setCreatingLead] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (initialConversationId) {
      setSelectedId(initialConversationId);
    }
  }, [initialConversationId]);

  const loadList = useCallback(async () => {
    const items = await api.listConversations(
      channelFilter === "all" ? undefined : channelFilter,
      search || undefined,
    );
    setConversations(items);
  }, [api, channelFilter, search]);

  const loadMessages = useCallback(async () => {
    if (!selectedId) {
      setMessages([]);
      setHasMoreOlder(false);
      return;
    }
    const items = await api.getConversationMessages(selectedId);
    setMessages(items);
    setHasMoreOlder(items.length >= 100);
  }, [api, selectedId]);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshTick]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages, refreshTick]);

  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, selectedId]);

  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const isPaused = (conv: Conversation) =>
    Boolean(conv.humanPausedUntil && new Date(conv.humanPausedUntil).getTime() > Date.now());

  const handleLoadOlder = async () => {
    const oldest = messages[0];
    if (!selectedId || !oldest || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const older = await api.getConversationMessages(selectedId, {
        limit: 100,
        before: oldest.createdAt,
      });
      setMessages((prev) => {
        const seen = new Set(prev.map((m) => m.id));
        const uniqueOlder = older.filter((m) => !seen.has(m.id));
        return [...uniqueOlder, ...prev];
      });
      setHasMoreOlder(older.length >= 100);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingOlder(false);
    }
  };

  const handleResume = async (id: string) => {
    try {
      await api.resumeConversation(id);
      await loadList();
      toast.success(t("conversations.resumedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleCreateLeadFromConversation = async (conv: Conversation) => {
    if (creatingLead || typeof api.createLead !== "function") return;
    setCreatingLead(true);
    try {
      const cleanAddress = conv.contactAddress.split("@")[0] ?? conv.contactAddress;
      await api.createLead({
        name: conv.contactName || cleanAddress,
        phone: conv.channel === "whatsapp" ? cleanAddress : null,
        email: conv.channel === "email" ? conv.contactAddress : null,
        source: conv.channel,
        conversationId: conv.id,
        notes: conv.lastSubject ? `Assunto: ${conv.lastSubject}` : null,
      });
      toast.success(t("conversations.leadCreatedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingLead(false);
    }
  };

  const sendReply = async () => {
    if (!selected) return;
    const text = replyText.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      const saved = await api.replyConversation(selected.id, text);
      setReplyText("");
      setMessages((prev) => (prev.some((m) => m.id === saved.id) ? prev : [...prev, saved]));
      await loadList();
      toast.success(t("conversations.replyQueued"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  const handleSendReply = (e: FormEvent) => {
    e.preventDefault();
    void sendReply();
  };

  const locale = i18n.language.startsWith("en") ? "en-US" : "pt-BR";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{t("conversations.title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              aria-label={t("conversations.searchPlaceholder")}
              className="w-56 rounded-xl border border-slate-300 bg-white py-1.5 pr-3 pl-8 text-sm dark:border-slate-700 dark:bg-slate-900"
              placeholder={t("conversations.searchPlaceholder")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="flex gap-1.5">
            {(["all", "whatsapp", "email"] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  channelFilter === ch
                    ? "bg-brand-600 text-white"
                    : "border border-slate-300 hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                }`}
              >
                {ch === "all" ? t("conversations.allChannels") : ch}
              </button>
            ))}
          </div>
        </div>
      </div>

      {conversations.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={t("common.empty")}
          description={t("conversations.emptyDescription")}
        />
      ) : (
        <div className="grid h-[calc(100vh-11.5rem)] min-h-[480px] gap-4 lg:grid-cols-3">
          {/* Conversation list (hidden on mobile when a conversation is open) */}
          <div
            className={`flex flex-col space-y-1.5 overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900 ${
              selected ? "hidden lg:flex" : "flex"
            }`}
          >
            {conversations.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => setSelectedId(conv.id)}
                className={`w-full rounded-xl p-3 text-left text-sm transition ${
                  conv.id === selectedId
                    ? "bg-brand-50 ring-1 ring-brand-200 dark:bg-brand-950/60 dark:ring-brand-800"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold">{conv.contactName}</span>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {formatRelativeTime(conv.lastMessageAt, i18n.language)}
                  </span>
                </div>
                <div className="mt-0.5 flex items-center justify-between gap-2">
                  <p className="truncate text-xs text-slate-500">
                    {formatContactAddress(conv.contactAddress, conv.channel)}
                  </p>
                  <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {conv.channel}
                  </span>
                </div>
                {conv.lastSubject && (
                  <p className="mt-0.5 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {conv.lastSubject}
                  </p>
                )}
                {isPaused(conv) && (
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <PauseCircle className="h-3 w-3" />
                    {t("conversations.humanPaused")}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Chat thread */}
          <div
            className={`min-h-0 flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900 ${
              selected ? "flex" : "hidden lg:flex"
            }`}
          >
            {!selected ? (
              <p className="m-auto text-sm text-slate-500">{t("conversations.selectPrompt")}</p>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      aria-label={t("conversations.backToList")}
                      onClick={() => setSelectedId(null)}
                      className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-slate-800"
                    >
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                    <div>
                      <h2 className="font-semibold">{selected.contactName}</h2>
                      <p className="text-xs text-slate-500">
                        {formatContactAddress(selected.contactAddress, selected.channel)}
                        {selected.lastSubject ? ` · ${selected.lastSubject}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {!selected.clientId && typeof api.createLead === "function" && (
                      <button
                        type="button"
                        disabled={creatingLead}
                        onClick={() => void handleCreateLeadFromConversation(selected)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        {t("conversations.sendToCrm")}
                      </button>
                    )}
                    {isPaused(selected) && (
                      <button
                        type="button"
                        onClick={() => void handleResume(selected.id)}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <PlayCircle className="h-3.5 w-3.5" />
                        {t("conversations.resumeAutomation")}
                      </button>
                    )}
                  </div>
                </div>

                <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
                  {hasMoreOlder && (
                    <div className="flex justify-center pb-2">
                      <button
                        type="button"
                        disabled={loadingOlder}
                        onClick={() => void handleLoadOlder()}
                        className="rounded-xl border border-slate-300 px-3 py-1 text-xs font-medium text-slate-600 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        {t("conversations.loadOlder")}
                      </button>
                    </div>
                  )}

                  {messages.map((msg) => {
                    const deliveryStatus: DeliveryStatus = msg.deliveryStatus ?? "sent";
                    const deliveryMeta = DELIVERY_STYLE[deliveryStatus];
                    const DeliveryIcon = deliveryMeta.icon;
                    const origin =
                      msg.direction === "outbound" ? getOutboundOrigin(msg.sender, t) : null;
                    const OriginIcon = origin?.icon;
                    const timeLabel = formatMessageTime(msg.createdAt, locale);

                    return (
                      <div
                        key={msg.id}
                        className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-sm ${
                          msg.direction === "outbound"
                            ? "ml-auto bg-brand-600 text-white"
                            : "bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-slate-100"
                        }`}
                      >
                        <p className="whitespace-pre-wrap">{msg.body}</p>
                        <div className="mt-1.5 flex flex-wrap items-center justify-end gap-1.5 text-[10px]">
                          {origin && OriginIcon && (
                            <span className="inline-flex items-center gap-1 rounded bg-black/15 px-1.5 py-0.5 font-medium">
                              <OriginIcon className="h-2.5 w-2.5" />
                              {origin.label}
                              {msg.actorName ? ` · ${msg.actorName}` : ""}
                            </span>
                          )}
                          {msg.isSimulation && (
                            <span className="rounded bg-black/20 px-1.5 py-0.5">
                              {t("conversations.simulationBadge")}
                            </span>
                          )}
                          {msg.direction === "outbound" && !msg.isSimulation && (
                            <span
                              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium ${deliveryMeta.className}`}
                            >
                              <DeliveryIcon
                                className={`h-2.5 w-2.5 ${
                                  deliveryStatus === "sending" ? "animate-spin" : ""
                                }`}
                              />
                              {t(`delivery.${deliveryStatus}`)}
                            </span>
                          )}
                          {timeLabel && (
                            <span
                              className={
                                msg.direction === "outbound" ? "text-white/75" : "text-slate-400"
                              }
                            >
                              {timeLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                <form
                  onSubmit={handleSendReply}
                  className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800"
                >
                  <div className="flex items-end gap-2">
                    <textarea
                      aria-label={t("conversations.replyPlaceholder")}
                      rows={2}
                      className="max-h-36 flex-1 resize-y rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 text-sm dark:border-slate-700"
                      placeholder={t("conversations.replyPlaceholder")}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      onKeyDown={(e) => {
                        if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                          e.preventDefault();
                          void sendReply();
                        }
                      }}
                    />
                    <button
                      type="submit"
                      disabled={sending || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      {t("conversations.sendReply")}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>{t("conversations.manualReplyHint")}</span>
                    <span>{t("conversations.sendShortcutHint")}</span>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
