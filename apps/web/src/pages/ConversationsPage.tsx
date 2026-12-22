import { useCallback, useEffect, useState } from "react";
import { PauseCircle, PlayCircle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Conversation, Message } from "@newrome/shared";
import type { ApiClient } from "../lib/api";

export function ConversationsPage({ api }: { api: ApiClient }) {
  const { t } = useTranslation();
  const [channelFilter, setChannelFilter] = useState<"all" | "email" | "whatsapp">("all");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);

  const loadList = useCallback(async () => {
    const items = await api.listConversations(channelFilter === "all" ? undefined : channelFilter);
    setConversations(items);
  }, [api, channelFilter]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    void api.getConversationMessages(selectedId).then(setMessages);
  }, [api, selectedId]);

  const selected = conversations.find((c) => c.id === selectedId) ?? null;
  const isPaused = (conv: Conversation) =>
    Boolean(conv.humanPausedUntil && new Date(conv.humanPausedUntil).getTime() > Date.now());

  const handleResume = async (id: string) => {
    await api.resumeConversation(id);
    await loadList();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold">{t("conversations.title")}</h1>
        <div className="flex gap-2">
          {(["all", "whatsapp", "email"] as const).map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => setChannelFilter(ch)}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium ${
                channelFilter === ch
                  ? "bg-blue-600 text-white"
                  : "border border-slate-300 dark:border-slate-700"
              }`}
            >
              {ch === "all" ? t("conversations.allChannels") : ch}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          {conversations.length === 0 ? (
            <p className="p-4 text-center text-sm text-slate-500">{t("common.empty")}</p>
          ) : (
            conversations.map((conv) => (
              <button
                key={conv.id}
                type="button"
                onClick={() => setSelectedId(conv.id)}
                className={`w-full rounded-lg p-3 text-left text-sm transition ${
                  conv.id === selectedId
                    ? "bg-blue-50 dark:bg-blue-950/60"
                    : "hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold">{conv.contactName}</span>
                  <span className="text-[11px] uppercase text-slate-500">{conv.channel}</span>
                </div>
                <p className="truncate text-xs text-slate-500">{conv.contactAddress}</p>
                {isPaused(conv) && (
                  <span className="mt-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                    <PauseCircle className="h-3 w-3" />
                    {t("conversations.humanPaused")}
                  </span>
                )}
              </button>
            ))
          )}
        </div>

        <div className="flex flex-col rounded-xl border border-slate-200 bg-white p-4 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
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
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <PlayCircle className="h-3.5 w-3.5" />
                    {t("conversations.resumeAutomation")}
                  </button>
                )}
              </div>

              <div className="flex-1 space-y-2 overflow-y-auto">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`max-w-[80%] rounded-lg px-3 py-2 text-sm ${
                      msg.direction === "outbound"
                        ? "ml-auto bg-blue-600 text-white"
                        : "bg-slate-100 dark:bg-slate-800"
                    }`}
                  >
                    <p>{msg.body}</p>
                    {msg.isSimulation && (
                      <span className="mt-1 inline-block rounded bg-black/20 px-1.5 py-0.5 text-[10px]">
                        {t("conversations.simulationBadge")}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
