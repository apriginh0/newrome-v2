import { useCallback, useEffect, useState } from "react";
import { Newspaper, RefreshCw, Send } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { DjenPublication } from "@newrome/shared";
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
  const [syncingDjen, setSyncingDjen] = useState(false);
  const [syncingBatch, setSyncingBatch] = useState(false);
  const [translatingId, setTranslatingId] = useState<string | null>(null);

  const loadPublications = useCallback(async () => {
    if (typeof api.listDjenPublications !== "function") return;
    try {
      const list = await api.listDjenPublications();
      setPublications(Array.isArray(list) ? list : []);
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
        `DataJud: ${res.synced}/${res.totalEligible} consultado(s), ${res.updated} atualizado(s).`,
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

  const locale = i18n.language.startsWith("en") ? "en-US" : "pt-BR";

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Newspaper className="h-4 w-4 text-brand-600 dark:text-brand-400" />
          <span>{t("cases.djenTitle")}</span>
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

      {publications.length === 0 ? (
        <p className="text-xs text-slate-500">{t("cases.djenEmpty")}</p>
      ) : (
        <div className="space-y-2">
          {publications.slice(0, 4).map((pub) => (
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
              <button
                type="button"
                disabled={translatingId === pub.id}
                onClick={() => void handleTranslatePub(pub)}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                <Send className="h-3 w-3" />
                {t("cases.djenSendCopilot")}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
