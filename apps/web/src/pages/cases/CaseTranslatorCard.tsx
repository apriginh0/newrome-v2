import { useEffect, useState } from "react";
import { AlertTriangle, Send, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ChannelType, LegalCase } from "@newrome/shared";
import type { PageId } from "../../components/Sidebar";
import { useToast } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";

interface CaseTranslatorCardProps {
  api: ApiClient;
  selectedCase: LegalCase;
  externalMovementText?: string | null;
  onDraftCreated?: () => void;
  onNavigate?: (page: PageId) => void;
}

export function CaseTranslatorCard({
  api,
  selectedCase,
  externalMovementText,
  onDraftCreated,
  onNavigate,
}: CaseTranslatorCardProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [movementInput, setMovementInput] = useState(selectedCase.lastMovementText ?? "");
  const [translatedPreview, setTranslatedPreview] = useState<string | null>(null);
  const [translatedFallback, setTranslatedFallback] = useState(false);
  const [draftChannel, setDraftChannel] = useState<ChannelType | "both">("whatsapp");
  const [translating, setTranslating] = useState(false);

  useEffect(() => {
    setMovementInput(selectedCase.lastMovementText ?? "");
    setTranslatedPreview(null);
    setTranslatedFallback(false);
  }, [selectedCase.id, selectedCase.lastMovementText]);

  useEffect(() => {
    if (externalMovementText) {
      setMovementInput(externalMovementText);
    }
  }, [externalMovementText]);

  const handleTranslate = async (createCopilotDraft: boolean) => {
    if (!movementInput.trim()) return;
    setTranslating(true);
    try {
      const res = await api.translateCaseMovement(selectedCase.id, {
        movementText: movementInput.trim(),
        createCopilotDraft,
        channel: draftChannel,
      });
      setTranslatedPreview(res.translatedText);
      setTranslatedFallback(Boolean(res.usedFallback));
      if (res.draftId) {
        const count = res.draftIds?.length ?? 1;
        toast.success(count > 1 ? t("cases.draftsCreatedBothToast") : t("cases.draftCreatedToast"));
        onDraftCreated?.();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setTranslating(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-brand-600 dark:text-brand-400" />
        <h3 className="text-sm font-semibold">{t("cases.translatorTitle")}</h3>
      </div>
      <p className="text-xs text-slate-500">{t("common.aiReviewNotice")}</p>
      <textarea
        rows={3}
        placeholder={t("cases.movementPlaceholder")}
        className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
        value={movementInput}
        onChange={(e) => setMovementInput(e.target.value)}
      />
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label={t("cases.translatorChannelLabel")}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
          value={draftChannel}
          onChange={(e) => setDraftChannel(e.target.value as ChannelType | "both")}
        >
          <option value="whatsapp">WhatsApp</option>
          <option value="email">E-mail</option>
          <option value="both">{t("cases.translatorChannelBoth")}</option>
        </select>
        <button
          type="button"
          disabled={translating || !movementInput.trim()}
          onClick={() => void handleTranslate(false)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-3.5 py-1.5 text-xs font-medium hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {t("cases.translateOnly")}
        </button>
        <button
          type="button"
          disabled={translating || !movementInput.trim() || !selectedCase.clientId}
          onClick={() => void handleTranslate(true)}
          className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {t("cases.translateAndDraft")}
        </button>
      </div>

      {translatedPreview && (
        <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-950 dark:border-emerald-900/60 dark:bg-emerald-950/30 dark:text-emerald-100">
          {translatedFallback && (
            <div className="flex items-start gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{t("cases.translatorFallbackNotice")}</span>
            </div>
          )}
          <div className="text-xs font-semibold">{t("cases.translatedPreview")}</div>
          <p className="whitespace-pre-wrap">{translatedPreview}</p>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("copilot")}
              className="text-xs font-semibold text-brand-700 underline dark:text-brand-300"
            >
              {t("nav.copilot")} →
            </button>
          )}
        </div>
      )}
    </section>
  );
}
