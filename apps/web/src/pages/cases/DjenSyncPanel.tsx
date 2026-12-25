import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Newspaper, RefreshCw, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DjenPublication, DjenSyncStatus } from "@newrome/shared";
import { useToast } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";
import { formatCivilDate } from "../../lib/format";

interface DjenSyncPanelProps {
  api: ApiClient;
  onChanged: () => void;
  onDraftCreated?: () => void;
}

export function DjenSyncPanel({ api, onChanged, onDraftCreated }: DjenSyncPanelProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [publications, setPublications] = useState<DjenPublication[]>([]);
  const [syncStatus, setSyncStatus] = useState<DjenSyncStatus | null>(null);
  const [filterMode, setFilterMode] = useState<"all" | "new">("all");
  const [expanded, setExpanded] = useState(false);
  const [syncingDjen, setSyncingDjen] = useState(false);
  const [syncingBatch, setSyncingBatch] = useState(false);
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [markingId, setMarkingId] = useState<string | null>(null);

  const loadPublications = useCallback(async () => {
    if (typeof api.listDjenPublications !== "function") return;
    try {
      const [list, statusRes] = await Promise.all([
        api.listDjenPublications(),
        typeof api.getDjenStatus === "function"
          ? api.getDjenStatus().catch(() => null)
          : Promise.resolve(null),
      ]);
      setPublications(Array.isArray(list) ? list : []);
      setSyncStatus(statusRes);
    } catch {
      setPublications([]);
    }
  }, [api]);

  useEffect(() => {
    void loadPublications();
  }, [loadPublications]);

  const handleSyncDjen = async () => {
    setSyncingDjen(true);
    try {
      const res = await api.syncDjen();
      if (res.ok) {
        toast.success(res.message);
        await loadPublications();
        onChanged();
      } else {
        toast.warning(res.message);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncingDjen(false);
    }
  };

  const handleBatchDatajud = async () => {
    setSyncingBatch(true);
    try {
      const res = await api.syncDatajudBatch();
      toast.info(
        t("cases.datajudBatchToast", {
          synced: res.synced,
          total: res.totalEligible,
          updated: res.updated,
        }),
      );
      onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncingBatch(false);
    }
  };

  const handleTranslatePub = async (pub: DjenPublication) => {
    setTranslatingId(pub.id);
    try {
      const res = await api.translateDjenPublication(pub.id, {
        createCopilotDraft: Boolean(pub.caseId),
        channel: "whatsapp",
      });
      toast.success(res.draftId ? t("cases.draftCreatedToast") : res.translatedText.slice(0, 120));
      if (res.draftId) onDraftCreated?.();
      await loadPublications();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setTranslatingId(null);
    }
  };

  const handleMarkReviewed = async (pub: DjenPublication) => {
    if (markingId || typeof api.updateDjenPublicationStatus !== "function") return;
    setMarkingId(pub.id);
    try {
      await api.updateDjenPublicationStatus(pub.id, "reviewed");
      await loadPublications();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setMarkingId(null);
    }
  };

  const locale = i18n.language.startsWith("en") ? "en-US" : "pt-BR";
  const filtered =
    filterMode === "new" ? publications.filter((p) => p.status === "new") : publications;
  const visible = expanded ? filtered : filtered.slice(0, 4);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
          <Newspaper className="h-4 w-4 text-brand-600 dark:text-brand-400" />
          <span>{t("cases.djenTitle")}</span>
          {publications.length > 0 && (
            <div className="ml-1 flex gap-1 text-[11px] font-medium">
              <button
                type="button"
                onClick={() => setFilterMode("all")}
                className={`rounded-md px-2 py-0.5 ${
                  filterMode === "all"
                    ? "bg-brand-600 text-white"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {t("cases.djenFilterAll")} ({publications.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode("new")}
                className={`rounded-md px-2 py-0.5 ${
                  filterMode === "new"
                    ? "bg-brand-600 text-white"
                    : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {t("cases.djenFilterNew")} ({publications.filter((p) => p.status === "new").length})
              </button>
            </div>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={syncingDjen}
            onClick={() => void handleSyncDjen()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingDjen ? "animate-spin" : ""}`} />
            {t("cases.djenSync")}
          </button>
          <button
            type="button"
            disabled={syncingBatch}
            onClick={() => void handleBatchDatajud()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${syncingBatch ? "animate-spin" : ""}`} />
            {t("cases.syncBatchDatajud")}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
        <span>
          {syncStatus?.lastSyncAt
            ? t("cases.djenLastSync", {
                date: new Date(syncStatus.lastSyncAt).toLocaleString(locale),
              })
            : t("cases.djenNeverSynced")}
        </span>
      </div>

      {syncStatus?.lastOk === false && syncStatus.lastMessage && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{t("cases.djenSyncFailed", { message: syncStatus.lastMessage })}</span>
        </div>
      )}

      {syncStatus?.lastTruncated && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{t("cases.djenTruncatedWarning")}</span>
        </div>
      )}

      {filtered.length === 0 ? (
        <p className="text-xs text-slate-500">{t("cases.djenEmpty")}</p>
      ) : (
        <div className="space-y-2">
          {visible.map((pub) => (
            <div
              key={pub.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-800/40"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 font-semibold">
                  <span>{formatCivilDate(pub.publicationDate, locale)}</span>
                  {pub.court && (
                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] dark:bg-slate-700">
                      {pub.court}
                    </span>
                  )}
                  {pub.caseTitle && (
                    <span className="text-brand-700 dark:text-brand-300">· {pub.caseTitle}</span>
                  )}
                </div>
                <p className="mt-0.5 line-clamp-2 text-slate-600 dark:text-slate-300">
                  {pub.summary}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                {pub.status === "new" && (
                  <button
                    type="button"
                    disabled={markingId === pub.id}
                    onClick={() => void handleMarkReviewed(pub)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1.5 text-[11px] font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Check className="h-3 w-3" />
                    {t("cases.djenMarkReviewed")}
                  </button>
                )}
                <button
                  type="button"
                  disabled={translatingId === pub.id}
                  onClick={() => void handleTranslatePub(pub)}
                  className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  <Send className="h-3 w-3" />
                  {t("cases.djenSendCopilot")}
                </button>
              </div>
            </div>
          ))}
          {filtered.length > 4 && (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
            >
              {expanded
                ? t("cases.djenShowLess")
                : t("cases.djenShowMore", { count: filtered.length })}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
