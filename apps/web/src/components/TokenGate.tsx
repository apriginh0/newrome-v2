import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AuthConfig } from "../lib/api";

interface TokenGateProps {
  defaultBaseUrl: string;
  onConnect: (auth: AuthConfig) => Promise<void>;
}

export function TokenGate({ defaultBaseUrl, onConnect }: TokenGateProps) {
  const { t } = useTranslation();
  const [baseUrl, setBaseUrl] = useState(defaultBaseUrl);
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await onConnect({ baseUrl: baseUrl.trim(), token: token.trim() });
    } catch {
      setError(t("tokenGate.invalid"));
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
            <ShieldCheck className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">{t("tokenGate.title")}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t("tokenGate.description")}
            </p>
          </div>
        </div>

        <label className="block space-y-1 text-sm">
          <span className="font-medium">{t("tokenGate.serverUrl")}</span>
          <input
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 dark:border-slate-700"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            required
          />
        </label>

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
          {submitting ? t("common.loading") : t("tokenGate.connect")}
        </button>
      </form>
    </main>
  );
}
