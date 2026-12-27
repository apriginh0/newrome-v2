import { useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CaseReminder, CaseReminderKind } from "@newrome/shared";
import { useToast } from "../../components/ToastProvider";
import type { ApiClient } from "../../lib/api";
import { formatCivilDate, isCivilDateOverdue } from "../../lib/format";

interface CaseRemindersCardProps {
  api: ApiClient;
  caseId: string;
  reminders: CaseReminder[];
  locale: string;
  onChanged: () => Promise<void>;
  onRequestDelete: (rem: CaseReminder) => void;
}

export function CaseRemindersCard({
  api,
  caseId,
  reminders,
  locale,
  onChanged,
  onRequestDelete,
}: CaseRemindersCardProps) {
  const { t } = useTranslation();
  const toast = useToast();
  const [showCompleted, setShowCompleted] = useState(false);
  const [saving, setSaving] = useState(false);

  const [remTitle, setRemTitle] = useState("");
  const [remDueAt, setRemDueAt] = useState("");
  const [remKind, setRemKind] = useState<CaseReminderKind>("deadline");

  const [editingRemId, setEditingRemId] = useState<string | null>(null);
  const [editRemTitle, setEditRemTitle] = useState("");
  const [editRemDueAt, setEditRemDueAt] = useState("");
  const [editRemKind, setEditRemKind] = useState<CaseReminderKind>("deadline");

  const handleAdd = async () => {
    if (!remTitle.trim() || !remDueAt || saving) return;
    setSaving(true);
    try {
      await api.createCaseReminder(caseId, {
        title: remTitle.trim(),
        dueAt: remDueAt,
        kind: remKind,
      });
      setRemTitle("");
      setRemDueAt("");
      toast.success(t("cases.reminderSaved"));
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (rem: CaseReminder) => {
    try {
      await api.updateCaseReminder(rem.id, { completed: !rem.completed });
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const startEdit = (rem: CaseReminder) => {
    setEditingRemId(rem.id);
    setEditRemTitle(rem.title);
    setEditRemDueAt(rem.dueAt.slice(0, 10));
    setEditRemKind(rem.kind);
  };

  const handleSaveEdit = async () => {
    if (!editingRemId || !editRemTitle.trim() || !editRemDueAt || saving) return;
    setSaving(true);
    try {
      await api.updateCaseReminder(editingRemId, {
        title: editRemTitle.trim(),
        dueAt: editRemDueAt,
        kind: editRemKind,
      });
      setEditingRemId(null);
      toast.success(t("cases.reminderUpdated"));
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const pendingRems = reminders.filter((r) => !r.completed);
  const completedRems = reminders.filter((r) => r.completed);

  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div>
        <h3 className="text-sm font-semibold">{t("cases.remindersTitle")}</h3>
        <p className="mt-0.5 text-xs text-slate-500">{t("cases.remindersDisclaimer")}</p>
      </div>

      <div className="grid gap-2 sm:grid-cols-12">
        <input
          placeholder={t("cases.reminderTitle")}
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-sm sm:col-span-5 dark:border-slate-700"
          value={remTitle}
          onChange={(e) => setRemTitle(e.target.value)}
        />
        <input
          type="date"
          className="rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-sm sm:col-span-3 dark:border-slate-700"
          value={remDueAt}
          onChange={(e) => setRemDueAt(e.target.value)}
        />
        <select
          className="rounded-xl border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
          value={remKind}
          onChange={(e) => setRemKind(e.target.value as CaseReminderKind)}
        >
          <option value="deadline">{t("cases.reminderKind.deadline")}</option>
          <option value="hearing">{t("cases.reminderKind.hearing")}</option>
          <option value="meeting">{t("cases.reminderKind.meeting")}</option>
          <option value="task">{t("cases.reminderKind.task")}</option>
        </select>
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleAdd()}
          className="rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50 sm:col-span-2 dark:bg-slate-100 dark:text-slate-900"
        >
          {t("cases.addReminder")}
        </button>
      </div>

      <div className="space-y-2.5">
        {pendingRems.length === 0 ? (
          <p className="text-xs text-slate-500">{t("cases.noPendingReminders")}</p>
        ) : (
          <div className="space-y-1.5">
            {pendingRems.map((rem) => {
              const isOverdue = isCivilDateOverdue(rem.dueAt);
              if (editingRemId === rem.id) {
                return (
                  <div
                    key={rem.id}
                    className="grid gap-2 rounded-xl border border-brand-300 bg-brand-50/40 p-2.5 sm:grid-cols-12 dark:border-brand-800 dark:bg-brand-950/20"
                  >
                    <input
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs sm:col-span-5 dark:border-slate-700 dark:bg-slate-900"
                      value={editRemTitle}
                      onChange={(e) => setEditRemTitle(e.target.value)}
                    />
                    <input
                      type="date"
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-3 dark:border-slate-700 dark:bg-slate-900"
                      value={editRemDueAt}
                      onChange={(e) => setEditRemDueAt(e.target.value)}
                    />
                    <select
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs sm:col-span-2 dark:border-slate-700 dark:bg-slate-900"
                      value={editRemKind}
                      onChange={(e) => setEditRemKind(e.target.value as CaseReminderKind)}
                    >
                      <option value="deadline">{t("cases.reminderKind.deadline")}</option>
                      <option value="hearing">{t("cases.reminderKind.hearing")}</option>
                      <option value="meeting">{t("cases.reminderKind.meeting")}</option>
                      <option value="task">{t("cases.reminderKind.task")}</option>
                    </select>
                    <div className="flex items-center justify-end gap-1 sm:col-span-2">
                      <button
                        type="button"
                        disabled={saving}
                        aria-label={t("common.save")}
                        onClick={() => void handleSaveEdit()}
                        className="rounded-lg bg-brand-600 p-1.5 text-white hover:bg-brand-700 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        aria-label={t("common.cancel")}
                        onClick={() => setEditingRemId(null)}
                        className="rounded-lg border border-slate-300 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              }
              return (
                <div
                  key={rem.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm dark:border-slate-800"
                >
                  <button
                    type="button"
                    title={t("cases.markReminderDone")}
                    onClick={() => void handleToggle(rem)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <Circle className="h-4 w-4 shrink-0 text-slate-400 hover:text-emerald-600" />
                    <span className="truncate">{rem.title}</span>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] dark:bg-slate-800">
                      {t(`cases.reminderKind.${rem.kind}`)}
                    </span>
                    <span
                      className={`shrink-0 text-xs ${
                        isOverdue ? "font-semibold text-rose-600" : "text-slate-500"
                      }`}
                    >
                      {formatCivilDate(rem.dueAt, locale)}
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      aria-label={t("cases.rescheduleReminder")}
                      title={t("cases.rescheduleReminder")}
                      onClick={() => startEdit(rem)}
                      className="rounded-lg p-1 text-slate-400 hover:text-brand-600"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={t("common.delete")}
                      onClick={() => onRequestDelete(rem)}
                      className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {completedRems.length > 0 && (
          <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setShowCompleted((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 dark:hover:text-slate-300"
            >
              {showCompleted ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
              {t("cases.completedRemindersToggle", { count: completedRems.length })}
            </button>
            {showCompleted && (
              <div className="mt-2 space-y-1.5">
                {completedRems.map((rem) => (
                  <div
                    key={rem.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/70 bg-slate-50/70 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-800/30"
                  >
                    <button
                      type="button"
                      title={t("cases.reopenReminder")}
                      onClick={() => void handleToggle(rem)}
                      className="flex min-w-0 flex-1 items-center gap-2 text-left"
                    >
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <span className="truncate text-slate-400 line-through">{rem.title}</span>
                      <span className="shrink-0 text-slate-400">
                        {formatCivilDate(rem.dueAt, locale)}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label={t("common.delete")}
                      onClick={() => onRequestDelete(rem)}
                      className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
