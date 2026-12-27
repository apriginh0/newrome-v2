import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { fetchBootstrapStatus, loginWithPassword, type AuthConfig } from "../lib/api";
import { ThemeBrandMark, ThemeEmptyOrnament } from "./ThemeArtwork";

interface TokenGateProps {
  defaultBaseUrl: string;
  initialTeamMode?: boolean;
  onConnect: (auth: AuthConfig) => Promise<void>;
}

export function TokenGate({ defaultBaseUrl, initialTeamMode = false, onConnect }: TokenGateProps) {
  const { t } = useTranslation();
  const [baseUrl, setBaseUrl] = useState(defaultBaseUrl);
  const [teamMode, setTeamMode] = useState(initialTeamMode);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setTeamMode(initialTeamMode);
  }, [initialTeamMode]);

  useEffect(() => {
    let active = true;
    void fetchBootstrapStatus(defaultBaseUrl)
      .then((res) => {
        if (active && res.teamMode) {
          setTeamMode(true);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [defaultBaseUrl]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (teamMode) {
        const res = await loginWithPassword(baseUrl.trim(), username.trim(), password);
        await onConnect({ baseUrl: baseUrl.trim(), token: res.token });
      } else {
        await onConnect({ baseUrl: baseUrl.trim(), token: token.trim() });
      }
    } catch {
      setError(teamMode ? t("tokenGate.invalidLogin") : t("tokenGate.invalid"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-br from-brand-50/70 via-slate-50 to-slate-100 p-6 dark:from-brand-950/30 dark:via-slate-950 dark:to-slate-950">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-8 shadow-xl dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="flex items-center gap-3.5">
          <div className="rounded-xl bg-brand-600 p-2.5 text-white shadow-xs">
            <ThemeBrandMark className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              {teamMode ? t("tokenGate.loginTitle") : t("tokenGate.title")}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {teamMode ? t("tokenGate.loginDescription") : t("tokenGate.description")}
            </p>
          </div>
        </div>

        {!teamMode && (
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t("tokenGate.serverUrl")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 dark:border-slate-700"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              required
            />
          </label>
        )}

        {teamMode ? (
          <>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("tokenGate.usernameLabel")}</span>
              <input
                autoComplete="username"
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 dark:border-slate-700"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1 text-sm">
              <span className="font-medium">{t("tokenGate.passwordLabel")}</span>
              <input
                type="password"
                autoComplete="current-password"
                className="w-full rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 dark:border-slate-700"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
          </>
        ) : (
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t("tokenGate.tokenLabel")}</span>
            <input
              type="password"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 dark:border-slate-700"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              required
            />
          </label>
        )}

        {error && (
          <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-brand-700 disabled:opacity-60"
        >
          {submitting
            ? t("common.loading")
            : teamMode
              ? t("tokenGate.loginButton")
              : t("tokenGate.connect")}
        </button>
        <ThemeEmptyOrnament />
      </form>
    </main>
  );
}
