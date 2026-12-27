import { useState } from "react";
import { CheckCircle2, Circle, Sparkles, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AIAuditSummary, AppSettings } from "@newrome/shared";
import type { ApiClient, ServerStatus } from "../lib/api";
import type { PageId } from "./Sidebar";
import { useToast } from "./ToastProvider";

const DISMISS_KEY = "newrome_onboarding_dismissed";

const SAMPLE_GUIDELINES = {
  pt: [
    {
      title: "Horário de atendimento",
      question: "Qual o horário de atendimento do escritório?",
      answer: "Atendemos de segunda a sexta-feira, das 09h às 18h (horário de Brasília).",
      category: "Atendimento",
    },
    {
      title: "Agendamento de consulta",
      question: "Como faço para agendar uma consulta ou reunião?",
      answer:
        "Para agendar uma reunião, informe seu nome completo, assunto desejado e preferência de período (manhã ou tarde). Nossa equipe confirmará o melhor horário.",
      category: "Agendamento",
    },
    {
      title: "Envio de documentos",
      question: "Como envio documentos para análise?",
      answer:
        "Você pode enviar os documentos em formato PDF diretamente por este canal ou pelo nosso e-mail oficial. Evite fotos desfocadas.",
      category: "Documentos",
    },
  ],
  en: [
    {
      title: "Business hours",
      question: "What are your business hours?",
      answer: "We are open Monday through Friday, from 9:00 AM to 6:00 PM.",
      category: "Support",
    },
    {
      title: "Book a consultation",
      question: "How can I schedule a consultation or meeting?",
      answer:
        "To schedule a meeting, please share your full name, topic, and preferred time window (morning or afternoon). Our team will confirm the best slot.",
      category: "Scheduling",
    },
    {
      title: "Submitting documents",
      question: "How do I send documents for review?",
      answer:
        "Please send documents in PDF format directly through this channel or our official email address. Avoid blurry photos.",
      category: "Documents",
    },
  ],
};

interface OnboardingCardProps {
  api: ApiClient;
  settings: AppSettings | null;
  status: ServerStatus;
  guidelinesCount: number;
  summary: AIAuditSummary | null;
  onNavigate?: (page: PageId) => void;
  onSamplesLoaded: () => void;
}

export function OnboardingCard({
  api,
  settings,
  status,
  guidelinesCount,
  summary,
  onNavigate,
  onSamplesLoaded,
}: OnboardingCardProps) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });
  const [loadingSamples, setLoadingSamples] = useState(false);

  const aiReady = Boolean(
    settings &&
    (settings.ai.hasApiKey || settings.ai.provider === "ollama" || settings.ai.provider === "cli"),
  );
  const guidelinesReady = guidelinesCount > 0;
  const channelReady =
    status.channels.email.status === "connected" || status.channels.whatsapp.status === "connected";
  const simulationReady = (summary?.totalCalls ?? 0) > 0;

  const steps = [
    {
      id: "ai",
      done: aiReady,
      label: t("onboarding.stepAi"),
      action:
        !aiReady && onNavigate ? (
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
          >
            {t("onboarding.goToSettings")}
          </button>
        ) : null,
    },
    {
      id: "guidelines",
      done: guidelinesReady,
      label: t("onboarding.stepGuidelines"),
      action: !guidelinesReady ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={loadingSamples}
            onClick={() => void handleLoadSamples()}
            className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <Sparkles className="h-3.5 w-3.5" />
            {t("onboarding.loadSamples")}
          </button>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("guidelines")}
              className="text-xs font-semibold text-brand-600 hover:underline dark:text-brand-400"
            >
              {t("onboarding.goToGuidelines")}
            </button>
          )}
        </div>
      ) : null,
    },
    {
      id: "channel",
      done: channelReady,
      label: t("onboarding.stepChannel"),
      action: null,
    },
    {
      id: "simulation",
      done: simulationReady,
      label: t("onboarding.stepSimulation"),
      action: null,
    },
  ];

  const completed = steps.filter((s) => s.done).length;

  async function handleLoadSamples() {
    setLoadingSamples(true);
    try {
      const lang = i18n.language.startsWith("en") ? "en" : "pt";
      for (const sample of SAMPLE_GUIDELINES[lang]) {
        await api.createGuideline(sample);
      }
      toast.success(t("onboarding.samplesLoaded"));
      onSamplesLoaded();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoadingSamples(false);
    }
  }

  const handleDismiss = () => {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore storage errors
    }
    setDismissed(true);
  };

  if (dismissed || completed === steps.length) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50/80 via-white to-white p-5 shadow-xs dark:border-brand-900/60 dark:from-brand-950/30 dark:via-slate-900 dark:to-slate-900">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            {t("onboarding.title")}
          </h2>
          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
            {t("onboarding.subtitle")}
          </p>
        </div>
        <div className="flex items-center gap-3">
          <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-semibold text-brand-700 dark:bg-brand-900/60 dark:text-brand-200">
            {completed}/{steps.length}
          </span>
          <button
            type="button"
            aria-label={t("onboarding.dismiss")}
            onClick={handleDismiss}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
        <div
          className="h-full rounded-full bg-brand-600 transition-all duration-300"
          style={{ width: `${(completed / steps.length) * 100}%` }}
        />
      </div>

      <ul className="mt-4 space-y-2.5">
        {steps.map((step) => (
          <li
            key={step.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-white/90 px-3.5 py-2.5 text-sm dark:border-slate-800 dark:bg-slate-900/80"
          >
            <span className="flex items-center gap-2.5">
              {step.done ? (
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <Circle className="h-4 w-4 shrink-0 text-slate-400" />
              )}
              <span
                className={
                  step.done
                    ? "text-slate-400 line-through dark:text-slate-500"
                    : "font-medium text-slate-800 dark:text-slate-200"
                }
              >
                {step.label}
              </span>
            </span>
            {step.action}
          </li>
        ))}
      </ul>
    </section>
  );
}
