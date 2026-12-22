import { useTranslation } from "react-i18next";
import type { ChannelStatus } from "@newrome/shared";

const COLOR_MAP: Record<ChannelStatus, string> = {
  stopped: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  starting: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  qr_required: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  connected: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  reconnecting: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300",
  error: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
};

export function StatusBadge({ status }: { status: ChannelStatus }) {
  const { t } = useTranslation();
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${COLOR_MAP[status]}`}
    >
      {t(`status.${status}`)}
    </span>
  );
}
