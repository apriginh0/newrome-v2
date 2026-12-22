import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  AlertCircle,
  Ban,
  Check,
  Clock,
  Inbox,
  Loader2,
  PauseCircle,
  PlayCircle,
  Send,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Conversation, DeliveryStatus, Message } from "@newrome/shared";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";

const DELIVERY_STYLE: Record<DeliveryStatus, { className: string; icon: typeof Check }> = {
  queued: { className: "bg-white/20 text-white", icon: Clock },
  sending: { className: "bg-amber-400/25 text-amber-100", icon: Loader2 },
  sent: { className: "bg-emerald-400/25 text-emerald-100", icon: Check },
  failed: { className: "bg-red-500/80 text-white", icon: AlertCircle },
  cancelled: { className: "bg-slate-900/50 text-slate-200", icon: Ban },
};

export function ConversationsPage({
  api,
  refreshTick = 0,
}: {
  api: ApiClient;
  refreshTick?: number;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [channelFilter, setChannelFilter] = useState<"all" | "email" | "whatsapp">("all");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [replyText, setReplyText] = useState("");
  const [sending, setSending] = useState(false);

  const loadList = useCallback(async () => {
    const items = await api.listConversations(channelFilter === "all" ? undefined : channelFilter);
    setConversations(items);
  }, [api, channelFilter]);

  const loadMessages = useCallback(async () => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    const items = await api.getConversationMessages(selectedId);
    setMessages(items);
  }, [api, selectedId]);

  useEffect(() => {
    void loadList();
  }, [loadList, refreshTick]);

  useEffect(() => {
    void loadMessages();
  }, [loadMessages, refreshTick]);

  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const isPaused = (conv: Conversation) =>
    Boolean(conv.humanPausedUntil && new Date(conv.humanPausedUntil).getTime() > Date.now());

  const handleResume = async (id: string) => {
    try {
      await api.resumeConversation(id);
      await loadList();
      toast.success(t("conversations.resumedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSendReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const text = replyText.trim();
    if (!text) return;
    setSending(true);
    try {
      const res = await api.replyConversation(selected.id, text);
      setReplyText("");
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message],
      );
      await loadList();
      toast.success(t("conversations.replyQueued"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{t("conversations.title")}</h1>
        <div className="flex gap-2">
          {(["all", "whatsapp", "email"] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setChannelFilter(ch)}
              className={`rounded-xl px-3.5 py-1.5 text-sm font-medium transition ${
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

      {conversations.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title={t("common.empty")}
          description={t("conversations.emptyDescription")}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            {conversations.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => setSelectedId(conv.id)}
                className={`w-full rounded-xl p-3 text-left text-sm transition ${
                  conv.id === selectedId
                    ? "bg-brand-50 dark:bg-brand-950/60"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{conv.contactName}</span>
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    {conv.channel}
                  </span>
                </div>
                <p className="truncate text-xs text-slate-500">{conv.contactAddress}</p>
                {isPaused(conv) && (
                  <span className="mt-1.5 inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <PauseCircle className="h-3 w-3" />
                    {t("conversations.humanPaused")}
                  </span>
                )}
              </button>
            ))}
          </div>

          <div className="flex min-h-[420px] flex-col rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
            {!selected ? (
              <p className="m-auto text-sm text-slate-500">{t("conversations.selectPrompt")}</p>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
                  <div>
                    <h2 className="font-semibold">{selected.contactName}</h2>
                    <p className="text-xs text-slate-500">{selected.contactAddress}</p>
                  </div>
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

                <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
                  {messages.map((msg) => {
                    const deliveryStatus: DeliveryStatus = msg.deliveryStatus ?? "sent";
                    const deliveryMeta = DELIVERY_STYLE[deliveryStatus];
                    const DeliveryIcon = deliveryMeta.icon;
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
                        </div>
                      </div>
                    );
                  })}
                </div>

                <form
                  onSubmit={handleSendReply}
                  className="mt-3 space-y-1.5 border-t border-slate-200 pt-3 dark:border-slate-800"
                >
                  <div className="flex gap-2">
                    <input
                      aria-label={t("conversations.replyPlaceholder")}
                      className="flex-1 rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 text-sm dark:border-slate-700"
                      placeholder={t("conversations.replyPlaceholder")}
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                    />
                    <button
                      type="submit"
                      disabled={sending || !replyText.trim()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                    >
                      <Send className="h-4 w-4" />
                      {t("conversations.sendReply")}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">{t("conversations.manualReplyHint")}</p>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
