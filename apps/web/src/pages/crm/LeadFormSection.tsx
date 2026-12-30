import { useTranslation } from "react-i18next";
import type { LeadSource, LeadUrgency } from "@newrome/shared";

export interface LeadFormValues {
  name: string;
  phone: string;
  email: string;
  area: string;
  source: LeadSource;
  urgency: LeadUrgency;
  estimatedValue: string;
  notes: string;
}

export function LeadFormSection({
  editingId,
  values,
  saving,
  onChange,
  onSave,
  onCancel,
}: {
  editingId: string | null;
  values: LeadFormValues;
  saving: boolean;
  onChange: (patch: Partial<LeadFormValues>) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation();

  return (
    <section className="space-y-3 rounded-2xl border border-brand-200 bg-white p-5 shadow-2xs dark:border-brand-900/60 dark:bg-slate-900">
      <h2 className="text-base font-semibold">
        {editingId ? t("crm.editLead") : t("crm.newLead")}
      </h2>
      <div className="grid gap-3 md:grid-cols-3">
        <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>{t("crm.name")}</span>
          <input
            placeholder={t("crm.name")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:text-slate-100"
            value={values.name}
            onChange={(e) => onChange({ name: e.target.value })}
          />
        </label>
        <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>{t("crm.phone")}</span>
          <input
            placeholder={t("crm.phone")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:text-slate-100"
            value={values.phone}
            onChange={(e) => onChange({ phone: e.target.value })}
          />
        </label>
        <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>{t("crm.email")}</span>
          <input
            placeholder={t("crm.email")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:text-slate-100"
            value={values.email}
            onChange={(e) => onChange({ email: e.target.value })}
          />
        </label>
        <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>{t("crm.areaLabel")}</span>
          <input
            placeholder={t("crm.area")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:text-slate-100"
            value={values.area}
            onChange={(e) => onChange({ area: e.target.value })}
          />
        </label>
        <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>{t("crm.sourceLabel")}</span>
          <select
            aria-label={t("crm.sourceLabel")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            value={values.source}
            onChange={(e) => onChange({ source: e.target.value as LeadSource })}
          >
            <option value="whatsapp">{t("crm.source.whatsapp")}</option>
            <option value="email">{t("crm.source.email")}</option>
            <option value="manual">{t("crm.source.manual")}</option>
            <option value="referral">{t("crm.source.referral")}</option>
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>{t("crm.urgencyLabel")}</span>
          <select
            aria-label={t("crm.urgencyLabel")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
            value={values.urgency}
            onChange={(e) => onChange({ urgency: e.target.value as LeadUrgency })}
          >
            <option value="high">{t("crm.urgency.high")}</option>
            <option value="medium">{t("crm.urgency.medium")}</option>
            <option value="low">{t("crm.urgency.low")}</option>
          </select>
        </label>
        <label className="block space-y-1 text-xs font-medium text-slate-600 dark:text-slate-300">
          <span>{t("crm.estimatedValue")}</span>
          <input
            type="number"
            min="0"
            placeholder={t("crm.estimatedValue")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:text-slate-100"
            value={values.estimatedValue}
            onChange={(e) => onChange({ estimatedValue: e.target.value })}
          />
        </label>
      </div>
      <textarea
        rows={2}
        placeholder={t("crm.notes")}
        className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
        value={values.notes}
        onChange={(e) => onChange({ notes: e.target.value })}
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
          className="rounded-xl border border-slate-300 px-4 py-2 text-sm dark:border-slate-700"
        >
          {t("common.cancel")}
        </button>
      </div>
    </section>
  );
}
