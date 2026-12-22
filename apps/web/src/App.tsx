import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import type { AppSettings, WsEvent } from "@newrome/shared";
import { PanicBanner, SecurityWarningBanner } from "./components/Banners";
import { Sidebar, type PageId } from "./components/Sidebar";
import { TokenGate } from "./components/TokenGate";
import { ApiClient, type AuthConfig, type ServerStatus } from "./lib/api";
import { AuditPage } from "./pages/AuditPage";
import { ClientsPage } from "./pages/ClientsPage";
import { ConversationsPage } from "./pages/ConversationsPage";
import { CopilotPage } from "./pages/CopilotPage";
import { DashboardPage } from "./pages/DashboardPage";
import { GuidelinesPage } from "./pages/GuidelinesPage";
import { SettingsPage } from "./pages/SettingsPage";
import { TemplatesPage } from "./pages/TemplatesPage";

const STORAGE_KEY = "newrome_auth";

export function App() {
  const { i18n } = useTranslation();
  const [auth, setAuth] = useState<AuthConfig | null>(null);
  const [booting, setBooting] = useState(true);
  const [activePage, setActivePage] = useState<PageId>("dashboard");
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [securityWarning, setSecurityWarning] = useState<string | null>(null);

  const api = useMemo(() => (auth ? new ApiClient(auth) : null), [auth]);

  const applyTheme = (theme: AppSettings["general"]["theme"]) => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else if (theme === "light") {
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
          if (!cfg.storageSecure && cfg.storageWarning) {
            setSecurityWarning(cfg.storageWarning);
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

  const refreshStatus = useCallback(async () => {
    if (!api) return;
    const next = await api.getStatus();
    setStatus(next);
    if (next.security.storageWarning) {
      setSecurityWarning(next.security.storageWarning);
    }
  }, [api]);

  useEffect(() => {
    if (!api) return;
    void refreshStatus().catch(() => {
      sessionStorage.removeItem(STORAGE_KEY);
      setAuth(null);
      setStatus(null);
    });
    void api
      .getSettings()
      .then((s) => {
        void i18n.changeLanguage(s.general.language);
        applyTheme(s.general.theme);
      })
      .catch(() => {});

    const disconnect = api.connectWs((event: WsEvent) => {
      if (event.type === "whatsapp:qr") {
        setQrDataUrl(event.payload.dataUrl);
      } else if (event.type === "channel:status") {
        setStatus((prev) =>
          prev
            ? { ...prev, channels: { ...prev.channels, [event.payload.channel]: event.payload } }
            : prev,
        );
      } else if (event.type === "panic:changed") {
        setStatus((prev) => (prev ? { ...prev, panicPaused: event.payload.paused } : prev));
      } else if (event.type === "draft:created" || event.type === "draft:updated") {
        void refreshStatus();
      } else if (event.type === "security:warning") {
        setSecurityWarning(event.payload.message);
      }
    });

    return () => disconnect();
  }, [api, i18n, refreshStatus]);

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
          window.location.origin.startsWith("http")
            ? window.location.origin
            : "http://127.0.0.1:3456"
        }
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

  return (
    <div className="flex min-h-screen">
      <Sidebar
        activePage={activePage}
        onSelect={setActivePage}
        pendingDraftsCount={status.pendingDraftsCount}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <SecurityWarningBanner warning={securityWarning} />
        <PanicBanner
          paused={status.panicPaused}
          onToggle={(paused) =>
            void api.togglePanic(paused).then(() => {
              void refreshStatus();
            })
          }
        />
        <main className="flex-1 overflow-y-auto p-6">
          {activePage === "dashboard" && (
            <DashboardPage
              api={api}
              status={status}
              qrDataUrl={qrDataUrl}
              onRefreshStatus={() => void refreshStatus()}
            />
          )}
          {activePage === "copilot" && (
            <CopilotPage api={api} onChanged={() => void refreshStatus()} />
          )}
          {activePage === "audit" && <AuditPage api={api} />}
          {activePage === "conversations" && <ConversationsPage api={api} />}
          {activePage === "guidelines" && <GuidelinesPage api={api} />}
          {activePage === "templates" && <TemplatesPage api={api} />}
          {activePage === "clients" && <ClientsPage api={api} />}
          {activePage === "settings" && (
            <SettingsPage
              api={api}
              onSettingsChanged={(next) => {
                applyTheme(next.general.theme);
                void refreshStatus();
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
