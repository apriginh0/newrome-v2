import { AlertOctagon, AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ChannelState, ChannelStatus, OperationMode } from "@newrome/shared";

const DOT_MAP: Record<ChannelStatus, string> = {
  stopped: "bg-slate-400",
  starting: "bg-amber-400 animate-pulse",
  qr_required: "bg-amber-500 animate-pulse",
  connected: "bg-emerald-500",
  reconnecting: "bg-orange-500 animate-pulse",
  error: "bg-red-500",
};

export function PanicBanner({
  paused,
  mode,
  channels,
  canPause = true,
  canResume = true,
  onToggle,
}: {
  paused: boolean;
  mode?: OperationMode;
  channels?: Record<"email" | "whatsapp", ChannelState>;
  canPause?: boolean;
  canResume?: boolean;
  onToggle: (next: boolean) => void;
}) {
  const { t } = useTranslation();

  if (paused) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-red-300 bg-red-600 px-4 py-2.5 text-sm font-semibold text-white sm:px-6 dark:border-red-900">
        <span className="flex items-center gap-2">
          <AlertOctagon className="h-4 w-4 shrink-0" />
          {t("panic.activeTitle")}
        </span>
        {canResume && (
          <button
            type="button"
            onClick={() => onToggle(false)}
            className="rounded-lg bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
          >
            {t("panic.resumeBtn")}
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-2 sm:px-6 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-400">
        {mode && (
          <span className="rounded-lg bg-brand-50 px-2.5 py-1 font-semibold text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
            {t(`modes.${mode}`)}
          </span>
        )}
        {channels && (
          <div className="hidden items-center gap-3 sm:flex">
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${DOT_MAP[channels.whatsapp.status]}`} />
              WhatsApp: {t(`status.${channels.whatsapp.status}`)}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${DOT_MAP[channels.email.status]}`} />
              E-mail: {t(`status.${channels.email.status}`)}
            </span>
          </div>
        )}
      </div>
      {canPause && (
        <button
          type="button"
          onClick={() => onToggle(true)}
          className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300 dark:hover:bg-red-950"
        >
          <AlertOctagon className="h-3.5 w-3.5" />
          {t("panic.pauseBtn")}
        </button>
      )}
    </div>
  );
}

export function SecurityWarningBanner({ warning }: { warning: string | null }) {
  const { t } = useTranslation();
  if (!warning) return null;
  return (
    <div className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-4 py-2 text-xs text-amber-900 sm:px-6 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>
        <strong>{t("security.insecureStorageTitle")}:</strong> {warning}
      </span>
    </div>
  );
}
