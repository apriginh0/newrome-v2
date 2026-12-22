import { AlertOctagon, AlertTriangle } from "lucide-react";
import { useTranslation } from "react-i18next";

export function PanicBanner({
  paused,
  onToggle,
}: {
  paused: boolean;
  onToggle: (next: boolean) => void;
}) {
  const { t } = useTranslation();

  if (paused) {
    return (
      <div className="flex items-center justify-between gap-4 border-b border-red-300 bg-red-600 px-6 py-2.5 text-sm font-semibold text-white dark:border-red-900">
        <span className="flex items-center gap-2">
          <AlertOctagon className="h-4 w-4" />
          {t("panic.activeTitle")}
        </span>
        <button
          type="button"
          onClick={() => onToggle(false)}
          className="rounded-md bg-white px-3 py-1 text-xs font-semibold text-red-700 hover:bg-red-50"
        >
          {t("panic.resumeBtn")}
        </button>
      </div>
    );
  }

  return (
    <div className="flex justify-end border-b border-slate-200 bg-white px-6 py-2 dark:border-slate-800 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => onToggle(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
      >
        <AlertOctagon className="h-3.5 w-3.5" />
        {t("panic.pauseBtn")}
      </button>
    </div>
  );
}

export function SecurityWarningBanner({ warning }: { warning: string | null }) {
  const { t } = useTranslation();
  if (!warning) return null;
  return (
    <div className="flex items-center gap-2 border-b border-amber-300 bg-amber-50 px-6 py-2 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/50 dark:text-amber-200">
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span>
        <strong>{t("security.insecureStorageTitle")}:</strong> {warning}
      </span>
    </div>
  );
}
