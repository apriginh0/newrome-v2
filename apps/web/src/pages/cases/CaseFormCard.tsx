import { useTranslation } from "react-i18next";
import type { Client } from "@newrome/shared";

interface CaseFormCardProps {
  editingId: string | null;
  clients: Client[];
  title: string;
  setTitle: (v: string) => void;
  cnjNumber: string;
  setCnjNumber: (v: string) => void;
  clientId: string;
  setClientId: (v: string) => void;
  area: string;
  setArea: (v: string) => void;
  court: string;
  setCourt: (v: string) => void;
  opposingParty: string;
  setOpposingParty: (v: string) => void;
  notes: string;
  setNotes: (v: string) => void;
  saving: boolean;
  onSave: () => void;
  onCancel: () => void;
}

export function CaseFormCard({
  editingId,
  clients,
  title,
  setTitle,
  cnjNumber,
  setCnjNumber,
  clientId,
  setClientId,
  area,
  setArea,
  court,
  setCourt,
  opposingParty,
  setOpposingParty,
  notes,
  setNotes,
  saving,
  onSave,
  onCancel,
}: CaseFormCardProps) {
  const { t } = useTranslation();

  return (
    <section className="space-y-3 rounded-2xl border border-brand-200 bg-white p-5 shadow-2xs dark:border-brand-900/60 dark:bg-slate-900">
      <h2 className="text-base font-semibold">
        {editingId ? t("cases.editCase") : t("cases.newCase")}
      </h2>
      <div className="grid gap-3 md:grid-cols-2">
        <input
          placeholder={t("cases.caseTitle")}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
        <input
          placeholder={t("cases.cnjNumber")}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 font-mono text-sm dark:border-slate-700"
          value={cnjNumber}
          onChange={(e) => setCnjNumber(e.target.value)}
        />
        <select
          aria-label={t("cases.client")}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-900"
          value={clientId}
          onChange={(e) => setClientId(e.target.value)}
        >
          <option value="">{t("cases.noClient")}</option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <input
          placeholder={t("cases.area")}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
          value={area}
          onChange={(e) => setArea(e.target.value)}
        />
        <input
          placeholder={t("cases.court")}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
          value={court}
          onChange={(e) => setCourt(e.target.value)}
        />
        <input
          placeholder={t("cases.opposingParty")}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
          value={opposingParty}
          onChange={(e) => setOpposingParty(e.target.value)}
        />
      </div>
      <textarea
        rows={2}
        placeholder={t("cases.notes")}
        className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={onSave}
          className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
        >
          {t("common.save")}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-xl border border-slate-300 px-4 py-2 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
        >
          {t("common.cancel")}
        </button>
      </div>
    </section>
  );
}
