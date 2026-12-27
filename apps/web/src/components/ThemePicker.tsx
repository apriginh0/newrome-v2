import { Check } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { AppSettings } from "@newrome/shared";

type ThemeId = AppSettings["general"]["theme"];

interface ThemeOptionMeta {
  id: ThemeId;
  bg: string;
  card: string;
  accent: string;
  border: string;
  ink: string;
  fontFamily?: string;
  labelKey: string;
  descKey: string;
}

const THEME_OPTIONS: ThemeOptionMeta[] = [
  {
    id: "system",
    bg: "linear-gradient(135deg, #f8fafc 50%, #0f172a 50%)",
    card: "#ffffff",
    accent: "#4f46e5",
    border: "#cbd5e1",
    ink: "#0f172a",
    labelKey: "themes.system",
    descKey: "themes.descSystem",
  },
  {
    id: "light",
    bg: "#f8fafc",
    card: "#ffffff",
    accent: "#4f46e5",
    border: "#cbd5e1",
    ink: "#0f172a",
    labelKey: "themes.light",
    descKey: "themes.descLight",
  },
  {
    id: "dark",
    bg: "#020617",
    card: "#0f172a",
    accent: "#6366f1",
    border: "#334155",
    ink: "#f1f5f9",
    labelKey: "themes.dark",
    descKey: "themes.descDark",
  },
  {
    id: "olinda",
    bg: "#fdf7eb",
    card: "#fffdf8",
    accent: "#0369a1",
    border: "#d1ba95",
    ink: "#23190f",
    fontFamily: '"Gelasio", Georgia, serif',
    labelKey: "themes.olinda",
    descKey: "themes.descOlinda",
  },
  {
    id: "manguebeat",
    bg: "#061113",
    card: "#0b1c1f",
    accent: "#10b981",
    border: "#1f434a",
    ink: "#eefaf7",
    fontFamily: '"Space Grotesk", sans-serif',
    labelKey: "themes.manguebeat",
    descKey: "themes.descManguebeat",
  },
  {
    id: "cordel",
    bg: "#f2e8d5",
    card: "#faf4e8",
    accent: "#991b1b",
    border: "#44382a",
    ink: "#17120d",
    fontFamily: '"Rye", "Gelasio", Georgia, serif',
    labelKey: "themes.cordel",
    descKey: "themes.descCordel",
  },
];

interface ThemePickerProps {
  value: ThemeId;
  onChange: (next: ThemeId) => void;
}

export function ThemePicker({ value, onChange }: ThemePickerProps) {
  const { t } = useTranslation();

  return (
    <div className="space-y-2">
      <span className="block text-sm font-medium">{t("settings.theme")}</span>
      <div
        role="radiogroup"
        aria-label={t("settings.theme")}
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
      >
        {THEME_OPTIONS.map((opt) => {
          const selected = value === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(opt.id)}
              className={`group flex flex-col gap-2 rounded-2xl border p-2.5 text-left transition ${
                selected
                  ? "border-brand-600 ring-2 ring-brand-500/30"
                  : "border-slate-200 hover:border-brand-400 dark:border-slate-700"
              }`}
            >
              {/* Mini UI preview card */}
              <div
                className="relative flex h-14 w-full items-end gap-1.5 overflow-hidden rounded-xl border p-2"
                style={{ background: opt.bg, borderColor: opt.border }}
              >
                <div
                  className="h-full w-6 shrink-0 rounded-md border"
                  style={{ backgroundColor: opt.card, borderColor: opt.border }}
                />
                <div
                  className="flex h-full flex-1 flex-col justify-between rounded-md border p-1.5"
                  style={{ backgroundColor: opt.card, borderColor: opt.border }}
                >
                  <div
                    className="h-1.5 w-10 rounded-full"
                    style={{ backgroundColor: opt.accent }}
                  />
                  <div className="flex items-center gap-1">
                    <span
                      className="h-1 w-8 rounded-full opacity-50"
                      style={{ backgroundColor: opt.ink }}
                    />
                    <span
                      className="text-[9px] font-bold"
                      style={{
                        color: opt.ink,
                        fontFamily: opt.fontFamily ?? "inherit",
                      }}
                    >
                      Aa
                    </span>
                  </div>
                </div>
                {selected && (
                  <span
                    className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full text-white"
                    style={{ backgroundColor: opt.accent }}
                  >
                    <Check className="h-2.5 w-2.5" />
                  </span>
                )}
              </div>

              <div className="px-0.5">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                  {t(opt.labelKey)}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {t(opt.descKey)}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
