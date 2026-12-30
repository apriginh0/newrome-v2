import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { Menu } from "lucide-react";
import { useTranslation } from "react-i18next";
import { hasPermissionLevel, type AppSettings, type WsEvent } from "@newrome/shared";
import { PanicBanner, SecurityWarningBanner } from "./components/Banners";
import { ConfirmModal } from "./components/ConfirmModal";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Sidebar, type PageId } from "./components/Sidebar";
import { CardSkeleton } from "./components/Skeleton";
import { ToastProvider, useToast } from "./components/ToastProvider";
import { TokenGate } from "./components/TokenGate";
import { ApiClient, fetchBootstrapStatus, type AuthConfig, type ServerStatus } from "./lib/api";

const AuditPage = lazy(() => import("./pages/AuditPage").then((m) => ({ default: m.AuditPage })));
const CasesPage = lazy(() => import("./pages/CasesPage").then((m) => ({ default: m.CasesPage })));
const ClientsPage = lazy(() =>
  import("./pages/ClientsPage").then((m) => ({ default: m.ClientsPage })),
);
const ConversationsPage = lazy(() =>
  import("./pages/ConversationsPage").then((m) => ({ default: m.ConversationsPage })),
);
const CopilotPage = lazy(() =>
  import("./pages/CopilotPage").then((m) => ({ default: m.CopilotPage })),
);
const CrmPage = lazy(() => import("./pages/CrmPage").then((m) => ({ default: m.CrmPage })));
const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage })),
);
const DocumentsPage = lazy(() =>
  import("./pages/DocumentsPage").then((m) => ({ default: m.DocumentsPage })),
);
const GuidelinesPage = lazy(() =>
  import("./pages/GuidelinesPage").then((m) => ({ default: m.GuidelinesPage })),
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage })),
);
const TemplatesPage = lazy(() =>
  import("./pages/TemplatesPage").then((m) => ({ default: m.TemplatesPage })),
);

const STORAGE_KEY = "newrome_auth";

export function App() {
  return (
    <ToastProvider>
      <ErrorBoundary>
        <AppShell />
      </ErrorBoundary>
    </ToastProvider>
  );
}

function AppShell() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const [auth, setAuth] = useState<AuthConfig | null>(null);
  const [booting, setBooting] = useState(true);
  const [activePage, setActivePage] = useState<PageId>("dashboard");
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [securityWarning, setSecurityWarning] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [focusedConversationId, setFocusedConversationId] = useState<string | null>(null);
  const [settingsDirty, setSettingsDirty] = useState(false);
  const [pendingPage, setPendingPage] = useState<PageId | null>(null);
  const [desktopBaseUrl, setDesktopBaseUrl] = useState<string | null>(null);
  const [bootstrapTeamMode, setBootstrapTeamMode] = useState(false);
  const isDesktop = Boolean(window.newromeDesktop?.getServerConfig);

  const [draftsTick, setDraftsTick] = useState(0);
  const [conversationsTick, setConversationsTick] = useState(0);
  const [auditTick, setAuditTick] = useState(0);
  const [dispatchesTick, setDispatchesTick] = useState(0);

  const api = useMemo(() => (auth ? new ApiClient(auth) : null), [auth]);

  const applyTheme = (theme: AppSettings["general"]["theme"]) => {
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    if (theme === "dark" || theme === "manguebeat") {
      root.classList.add("dark");
    } else if (theme === "light" || theme === "olinda" || theme === "cordel") {
      root.classList.remove("dark");
    } else {
      const prefersDark =
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-color-scheme: dark)").matches;
      root.classList.toggle("dark", prefersDark);
    }
  };

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        if (window.newromeDesktop?.getServerConfig) {
          const cfg = await window.newromeDesktop.getServerConfig();
          if (!active) return;
          setDesktopBaseUrl(cfg.baseUrl);
          if (!cfg.storageSecure && cfg.storageWarning) {
            setSecurityWarning(cfg.storageWarning);
          }
          const bootstrap = await fetchBootstrapStatus(cfg.baseUrl).catch(() => ({
            teamMode: false,
          }));
          if (!active) return;
          if (bootstrap.teamMode) {
            setBootstrapTeamMode(true);
            const saved = sessionStorage.getItem(STORAGE_KEY);
            if (saved) {
              const parsed = JSON.parse(saved) as AuthConfig;
              if (parsed.baseUrl && parsed.token && active) {
                setAuth(parsed);
              }
            }
            return;
          }
          setAuth({ baseUrl: cfg.baseUrl, token: cfg.token });
          return;
        }
        const saved = sessionStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as AuthConfig;
          if (parsed.baseUrl && parsed.token && active) {
            setAuth(parsed);
          }
        }
      } catch {
        // Fallback to TokenGate
      } finally {
        if (active) setBooting(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const refreshStatus = useCallback(
    async (backgroundPoll = true) => {
      if (!api) return;
      const next = await api.getStatus(backgroundPoll);
      setStatus(next);
      if (next.language) {
        void i18n.changeLanguage(next.language);
      }
      if (next.theme) {
        applyTheme(next.theme);
      }
      if (next.security.storageWarning) {
        setSecurityWarning(next.security.storageWarning);
      }
    },
    [api, i18n],
  );

  useEffect(() => {
    if (!api) return;
    void refreshStatus(true).catch(() => {
      sessionStorage.removeItem(STORAGE_KEY);
      setAuth(null);
      setStatus(null);
    });

    const onWindowError = (event: ErrorEvent) => {
      if (typeof api.reportClientError === "function" && event.message) {
        void api
          .reportClientError({
            message: event.message,
            stack: event.error instanceof Error ? event.error.stack : undefined,
            scope: "window",
            route: activePage,
          })
          .catch(() => {});
      }
    };
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      if (typeof api.reportClientError === "function") {
        const msg =
          event.reason instanceof Error ? event.reason.message : String(event.reason ?? "Unknown");
        void api
          .reportClientError({
            message: msg,
            stack: event.reason instanceof Error ? event.reason.stack : undefined,
            scope: "promise",
            route: activePage,
          })
          .catch(() => {});
      }
    };
    window.addEventListener("error", onWindowError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    const unsubHidden = window.newromeDesktop?.onWindowHidden?.(() => {
      if (status?.teamMode) {
        sessionStorage.removeItem(STORAGE_KEY);
        setAuth(null);
        setStatus(null);
      }
    });

    // Proactive client-side idle lock in Team Mode (based strictly on real human input)
    let lastHumanActivityMs = Date.now();
    const touchHumanActivity = () => {
      lastHumanActivityMs = Date.now();
    };
    window.addEventListener("pointerdown", touchHumanActivity, { passive: true });
    window.addEventListener("keydown", touchHumanActivity, { passive: true });
    const idleCheckTimer = window.setInterval(() => {
      if (!status?.teamMode) return;
      const idleMinutes = Math.max(5, status.security.sessionIdleMinutes ?? 30);
      if (Date.now() - lastHumanActivityMs >= idleMinutes * 60_000) {
        if (typeof api.logout === "function") {
          void api.logout().catch(() => {});
        }
        sessionStorage.removeItem(STORAGE_KEY);
        setAuth(null);
        setStatus(null);
      }
    }, 30_000);

    const disconnect = api.connectWs(
      (event: WsEvent) => {
        if (event.type === "whatsapp:qr") {
          setQrDataUrl(event.payload.dataUrl);
        } else if (event.type === "channel:status") {
          setStatus((prev) =>
            prev
              ? {
                  ...prev,
                  channels: { ...prev.channels, [event.payload.channel]: event.payload },
                }
              : prev,
          );
        } else if (event.type === "panic:changed") {
          setStatus((prev) => (prev ? { ...prev, panicPaused: event.payload.paused } : prev));
        } else if (event.type === "draft:created" || event.type === "draft:updated") {
          setDraftsTick((n) => n + 1);
          void refreshStatus();
          if (
            event.type === "draft:created" &&
            typeof document !== "undefined" &&
            document.hidden &&
            typeof Notification !== "undefined" &&
            Notification.permission === "granted"
          ) {
            try {
              new Notification(i18n.t("notifications.newDraftTitle"), {
                body:
                  event.payload.contactName ??
                  event.payload.contactAddress ??
                  i18n.t("notifications.newDraftBody"),
              });
            } catch {
              // ignore OS notification error in unsupported environments
            }
          }
        } else if (event.type === "message:received" || event.type === "message:updated") {
          setConversationsTick((n) => n + 1);
        } else if (event.type === "audit:logged") {
          setAuditTick((n) => n + 1);
        } else if (event.type === "dispatch:completed") {
          setDispatchesTick((n) => n + 1);
        } else if (event.type === "security:warning") {
          setSecurityWarning(event.payload.message);
        }
      },
      (connected) => setWsConnected(connected),
      () => {
        sessionStorage.removeItem(STORAGE_KEY);
        setAuth(null);
        setStatus(null);
      },
    );

    return () => {
      window.removeEventListener("error", onWindowError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
      window.removeEventListener("pointerdown", touchHumanActivity);
      window.removeEventListener("keydown", touchHumanActivity);
      window.clearInterval(idleCheckTimer);
      unsubHidden?.();
      disconnect();
    };
  }, [activePage, api, i18n, refreshStatus, status?.security.sessionIdleMinutes, status?.teamMode]);

  const handleConnect = async (nextAuth: AuthConfig) => {
    const testClient = new ApiClient(nextAuth);
    const nextStatus = await testClient.getStatus();
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(nextAuth));
    setAuth(nextAuth);
    setStatus(nextStatus);
  };

  if (booting) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6 text-sm text-slate-500">
        NewRome v2...
      </main>
    );
  }

  if (!auth || !api) {
    return (
      <TokenGate
        defaultBaseUrl={
          desktopBaseUrl ??
          (window.location.origin.startsWith("http")
            ? window.location.origin
            : "http://127.0.0.1:3456")
        }
        initialTeamMode={bootstrapTeamMode}
        onConnect={handleConnect}
      />
    );
  }

  if (!status) {
    return (
      <main className="flex min-h-screen items-center justify-center p-6 text-sm text-slate-500">
        NewRome v2...
      </main>
    );
  }

  const handleSelectPage = (next: PageId) => {
    if (activePage === "settings" && next !== "settings" && settingsDirty) {
      setPendingPage(next);
      return;
    }
    setActivePage(next);
  };

  const handleLogout = () => {
    if (typeof api.logout === "function") {
      void api.logout().catch(() => {});
    }
    sessionStorage.removeItem(STORAGE_KEY);
    setSettingsDirty(false);
    setPendingPage(null);
    setAuth(null);
    setStatus(null);
  };

  return (
    <div className="flex min-h-screen">
      <Sidebar
        activePage={activePage}
        onSelect={handleSelectPage}
        pendingDraftsCount={status.pendingDraftsCount}
        wsConnected={wsConnected}
        currentUser={status.currentUser}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onLogout={!isDesktop || status.teamMode ? handleLogout : undefined}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5 md:hidden dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            aria-label={t("common.openMenu")}
            onClick={() => setMobileMenuOpen(true)}
            className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold tracking-tight text-brand-600 dark:text-brand-400">
            {t("app.name")}
          </span>
          <span
            className={`h-2.5 w-2.5 rounded-full ${
              wsConnected ? "bg-emerald-500" : "animate-pulse bg-amber-500"
            }`}
            title={wsConnected ? t("ws.connected") : t("ws.reconnecting")}
          />
        </div>
        <SecurityWarningBanner warning={securityWarning} />
        <PanicBanner
          paused={status.panicPaused}
          mode={status.mode}
          channels={status.channels}
          canPause={
            !status.currentUser || hasPermissionLevel(status.currentUser.permissionLevel, "level_2")
          }
          canResume={
            !status.currentUser || hasPermissionLevel(status.currentUser.permissionLevel, "level_3")
          }
          onToggle={(paused) =>
            void api
              .togglePanic(paused)
              .then(() => {
                void refreshStatus(false);
              })
              .catch((err: unknown) => {
                toast.error(err instanceof Error ? err.message : String(err));
              })
          }
        />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6">
          <div className="mx-auto max-w-6xl">
            <Suspense fallback={<CardSkeleton rows={4} />}>
              {activePage === "dashboard" && (
                <DashboardPage
                  api={api}
                  status={status}
                  qrDataUrl={qrDataUrl}
                  auditTick={auditTick}
                  onNavigate={handleSelectPage}
                  onRefreshStatus={() => void refreshStatus()}
                />
              )}
              {activePage === "copilot" && (
                <CopilotPage
                  api={api}
                  refreshTick={draftsTick}
                  currentUser={status.currentUser}
                  onChanged={() => void refreshStatus(false)}
                  onOpenConversation={(convId) => {
                    setFocusedConversationId(convId);
                    setActivePage("conversations");
                  }}
                />
              )}
              {activePage === "audit" && <AuditPage api={api} refreshTick={auditTick} />}
              {activePage === "conversations" && (
                <ConversationsPage
                  api={api}
                  refreshTick={conversationsTick}
                  initialConversationId={focusedConversationId}
                />
              )}
              {activePage === "cases" && (
                <CasesPage
                  api={api}
                  onDraftCreated={() => void refreshStatus()}
                  onNavigate={handleSelectPage}
                />
              )}
              {activePage === "crm" && <CrmPage api={api} currentUser={status.currentUser} />}
              {activePage === "documents" && <DocumentsPage api={api} />}
              {activePage === "guidelines" && <GuidelinesPage api={api} />}
              {activePage === "templates" && (
                <TemplatesPage api={api} refreshTick={dispatchesTick} />
              )}
              {activePage === "clients" && (
                <ClientsPage api={api} currentUser={status.currentUser} />
              )}
              {activePage === "settings" && (
                <SettingsPage
                  api={api}
                  onDirtyChange={setSettingsDirty}
                  onSessionUpgraded={handleConnect}
                  onSettingsChanged={(next) => {
                    applyTheme(next.general.theme);
                    void refreshStatus(false);
                  }}
                />
              )}
            </Suspense>
          </div>
        </main>
      </div>

      <ConfirmModal
        open={pendingPage !== null}
        title={t("confirm.unsavedLeaveTitle")}
        message={t("confirm.unsavedLeaveMessage")}
        confirmLabel={t("confirm.unsavedLeaveConfirm")}
        onConfirm={() => {
          const target = pendingPage;
          setPendingPage(null);
          setSettingsDirty(false);
          if (target) setActivePage(target);
        }}
        onCancel={() => setPendingPage(null)}
      />
    </div>
  );
}
