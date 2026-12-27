import { CalendarClock } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CaseReminder } from "@newrome/shared";
import { formatCivilDate, isCivilDateOverdue } from "../../lib/format";

interface UpcomingDeadlinesStripProps {
  upcoming: CaseReminder[];
  upcomingDays: 7 | 15 | 30;
  onChangeDays: (days: 7 | 15 | 30) => void;
  onSelectCase: (caseId: string) => void;
  locale: string;
}

export function UpcomingDeadlinesStrip({
  upcoming,
  upcomingDays,
  onChangeDays,
  onSelectCase,
  locale,
}: UpcomingDeadlinesStripProps) {
  const { t } = useTranslation();

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <CalendarClock className="h-4 w-4 text-brand-600 dark:text-brand-400" />
          <span>{t("cases.upcomingTitle")}</span>
        </div>
        <div className="flex items-center gap-1 text-[11px] font-medium">
          {([7, 15, 30] as const).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => onChangeDays(days)}
              className={`rounded-md px-2 py-0.5 transition ${
                upcomingDays === days
                  ? "bg-brand-600 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              }`}
            >
              {t("cases.upcomingDaysOption", { days })}
            </button>
          ))}
        </div>
      </div>
      {upcoming.length === 0 ? (
        <p className="text-xs text-slate-500">{t("cases.upcomingEmpty")}</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {upcoming.slice(0, 6).map((rem) => {
            const isOverdue = isCivilDateOverdue(rem.dueAt);
            return (
              <button
                key={rem.id}
                type="button"
                onClick={() => onSelectCase(rem.caseId)}
                className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                  isOverdue
                    ? "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
                    : "border-slate-200 bg-slate-50 text-slate-800 hover:border-brand-400 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200"
                }`}
              >
                <span className="font-semibold">{formatCivilDate(rem.dueAt, locale)}</span>
                <span>· {rem.title}</span>
                {rem.caseTitle && <span className="opacity-70">({rem.caseTitle})</span>}
                {isOverdue && (
                  <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                    {t("cases.overdue")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
