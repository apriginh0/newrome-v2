import {
  BookOpen,
  Briefcase,
  FileText,
  FolderSearch,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Settings,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TeamUser } from "@newrome/shared";
import { ThemeBrandMark } from "./ThemeArtwork";

export type PageId =
  | "dashboard"
  | "copilot"
  | "audit"
  | "conversations"
  | "cases"
  | "crm"
  | "documents"
  | "guidelines"
  | "templates"
  | "clients"
  | "settings";

interface SidebarProps {
  activePage: PageId;
  onSelect: (page: PageId) => void;
  pendingDraftsCount: number;
  wsConnected?: boolean;
  currentUser?: TeamUser | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onLogout?: () => void;
}

const ITEMS: Array<{ id: PageId; icon: typeof LayoutDashboard; labelKey: string }> = [
  { id: "dashboard", icon: LayoutDashboard, labelKey: "nav.dashboard" },
  { id: "copilot", icon: MessageSquareText, labelKey: "nav.copilot" },
  { id: "audit", icon: ShieldAlert, labelKey: "nav.audit" },
  { id: "conversations", icon: Inbox, labelKey: "nav.conversations" },
  { id: "cases", icon: Briefcase, labelKey: "nav.cases" },
  { id: "crm", icon: KanbanSquare, labelKey: "nav.crm" },
  { id: "documents", icon: FolderSearch, labelKey: "nav.documents" },
  { id: "guidelines", icon: BookOpen, labelKey: "nav.guidelines" },
  { id: "templates", icon: FileText, labelKey: "nav.templates" },
  { id: "clients", icon: Users, labelKey: "nav.clients" },
  { id: "settings", icon: Settings, labelKey: "nav.settings" },
];

export function Sidebar({
  activePage,
  onSelect,
  pendingDraftsCount,
  wsConnected = true,
  currentUser = null,
  mobileOpen = false,
  onCloseMobile,
  onLogout,
}: SidebarProps) {
  const { t } = useTranslation();

  const visibleItems = ITEMS.filter((item) => {
    if (item.id === "settings" && currentUser && currentUser.permissionLevel !== "level_4") {
      return false;
    }
    return true;
  });

  const handleSelect = (page: PageId) => {
    onSelect(page);
    onCloseMobile?.();
  };

  const content = (
    <div className="flex h-full w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-600 text-white shadow-xs">
            <ThemeBrandMark className="h-4 w-4" />
          </div>
          <div>
            <div className="text-base font-bold tracking-tight text-slate-900 dark:text-white">
              {t("app.name")}
            </div>
            <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
              {t("app.subtitle")}
            </div>
          </div>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            aria-label={t("common.cancel")}
            onClick={onCloseMobile}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 md:hidden dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      <nav className="flex-1 space-y-1 p-3">
        {visibleItems.map((item) => {
          const Icon = item.icon;
          const active = item.id === activePage;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-brand-50 text-brand-700 shadow-2xs dark:bg-brand-950/60 dark:text-brand-300"
                  : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/80"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4" />
                {t(item.labelKey)}
              </span>
              {item.id === "copilot" && pendingDraftsCount > 0 && (
                <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-semibold text-white">
                  {pendingDraftsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-slate-200 px-4 py-3 text-xs dark:border-slate-800">
        {currentUser && (
          <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 dark:bg-slate-800/70">
            <div className="min-w-0">
              <div className="truncate font-semibold text-slate-800 dark:text-slate-100">
                {currentUser.displayName}
              </div>
              <div className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {t(`team.levels.${currentUser.permissionLevel}`)}
                {currentUser.roleLabel ? ` · ${currentUser.roleLabel}` : ""}
              </div>
            </div>
          </div>
        )}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
            <span
              className={`h-2 w-2 rounded-full ${
                wsConnected ? "bg-emerald-500" : "animate-pulse bg-amber-500"
              }`}
            />
            <span>{wsConnected ? t("ws.connected") : t("ws.reconnecting")}</span>
          </div>
          {onLogout && (
            <button
              type="button"
              title={t("ws.lockSession")}
              aria-label={t("ws.lockSession")}
              onClick={onLogout}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden md:flex">{content}</aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 flex bg-slate-950/50 backdrop-blur-xs md:hidden"
          onClick={onCloseMobile}
        >
          <aside className="h-full" onClick={(e) => e.stopPropagation()}>
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
