import {
  BookOpen,
  FileText,
  Inbox,
  LayoutDashboard,
  MessageSquareText,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import { useTranslation } from "react-i18next";

export type PageId =
  | "dashboard"
  | "copilot"
  | "audit"
  | "conversations"
  | "guidelines"
  | "templates"
  | "clients"
  | "settings";

interface SidebarProps {
  activePage: PageId;
  onSelect: (page: PageId) => void;
  pendingDraftsCount: number;
}

const ITEMS: Array<{ id: PageId; icon: typeof LayoutDashboard; labelKey: string }> = [
  { id: "dashboard", icon: LayoutDashboard, labelKey: "nav.dashboard" },
  { id: "copilot", icon: MessageSquareText, labelKey: "nav.copilot" },
  { id: "audit", icon: ShieldAlert, labelKey: "nav.audit" },
  { id: "conversations", icon: Inbox, labelKey: "nav.conversations" },
  { id: "guidelines", icon: BookOpen, labelKey: "nav.guidelines" },
  { id: "templates", icon: FileText, labelKey: "nav.templates" },
  { id: "clients", icon: Users, labelKey: "nav.clients" },
  { id: "settings", icon: Settings, labelKey: "nav.settings" },
];

export function Sidebar({ activePage, onSelect, pendingDraftsCount }: SidebarProps) {
  const { t } = useTranslation();

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="text-lg font-bold tracking-tight text-blue-600 dark:text-blue-400">
          {t("app.name")}
        </div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{t("app.subtitle")}</div>
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {ITEMS.map((item) => {
          const Icon = item.icon;
          const active = item.id === activePage;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(item.id)}
              className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition ${
                active
                  ? "bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" />
                {t(item.labelKey)}
              </span>
              {item.id === "copilot" && pendingDraftsCount > 0 && (
                <span className="rounded-full bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white">
                  {pendingDraftsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
