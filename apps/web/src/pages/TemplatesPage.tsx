import { useCallback, useEffect, useState, type FormEvent } from "react";
import { FileText, Pencil, Send, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Client, Template, TemplateDispatchLog } from "@newrome/shared";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";

export function TemplatesPage({ api, refreshTick = 0 }: { api: ApiClient; refreshTick?: number }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [dispatches, setDispatches] = useState<TemplateDispatchLog[]>([]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [triggerKey, setTriggerKey] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>("");
  const [selectedClientIds, setSelectedClientIds] = useState<string[]>([]);
  const [channels, setChannels] = useState<Array<"email" | "whatsapp">>(["email"]);
  const [preview, setPreview] = useState<{ subject: string; body: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [tmpls, cls, logs] = await Promise.all([
      api.listTemplates(),
      api.listClients(),
      api.listDispatches(),
    ]);
    setTemplates(tmpls);
    setClients(cls);
    setDispatches(logs);
  }, [api]);

  useEffect(() => {
    void load();
  }, [load, refreshTick]);

  const resetForm = () => {
    setEditingId(null);
    setTriggerKey("");
    setSubject("");
    setBody("");
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      if (editingId) {
        await api.updateTemplate(editingId, { triggerKey, subject, body });
      } else {
        await api.createTemplate({ triggerKey, subject, body });
      }
      resetForm();
      await load();
      toast.success(t("templates.savedToast"));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteId) return;
    const id = deleteId;
    setDeleteId(null);
    try {
      await api.deleteTemplate(id);
      if (editingId === id) resetForm();
      await load();
      toast.info(t("templates.deletedToast"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const toggleClient = (id: string) => {
    setSelectedClientIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleChannel = (ch: "email" | "whatsapp") => {
    setChannels((prev) => (prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]));
  };

  const handlePreview = async () => {
    const firstClient = selectedClientIds[0];
    if (!selectedTemplateId || !firstClient) return;
    try {
      setPreview(await api.previewTemplate(selectedTemplateId, firstClient));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleDispatch = async () => {
    if (!selectedTemplateId || selectedClientIds.length === 0 || channels.length === 0) return;
    setError(null);
    try {
      await api.dispatchTemplate(selectedTemplateId, {
        clientIds: selectedClientIds,
        channels,
      });
      await load();
      toast.success(t("templates.dispatchedToast"));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight">{t("templates.title")}</h1>
      {error && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {error}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {templates.length === 0 ? (
            <EmptyState
              icon={FileText}
              title={t("common.empty")}
              description={t("templates.emptyDescription")}
            />
          ) : (
            templates.map((tmpl) => (
              <div
                key={tmpl.id}
                className="flex items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="space-y-1">
                  <p className="font-mono font-bold text-brand-600 dark:text-brand-400">
                    ⚡ {tmpl.triggerKey}
                  </p>
                  <p className="text-xs font-medium text-slate-500">{tmpl.subject}</p>
                  <p className="whitespace-pre-wrap text-slate-600 dark:text-slate-300">
                    {tmpl.body}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <button
                    type="button"
                    aria-label={t("common.edit")}
                    onClick={() => {
                      setEditingId(tmpl.id);
                      setTriggerKey(tmpl.triggerKey);
                      setSubject(tmpl.subject);
                      setBody(tmpl.body);
                    }}
                    className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={t("common.delete")}
                    onClick={() => setDeleteId(tmpl.id)}
                    className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="font-semibold">
            {editingId ? t("templates.editTemplate") : t("templates.newTemplate")}
          </h2>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t("templates.triggerKey")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={triggerKey}
              onChange={(e) => setTriggerKey(e.target.value)}
              required
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t("templates.subject")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              required
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t("templates.body")}</span>
            <textarea
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
            />
          </label>
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              {editingId ? t("common.save") : t("common.create")}
            </button>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="rounded-xl border border-slate-300 px-3 py-2 text-sm dark:border-slate-700"
              >
                {t("common.cancel")}
              </button>
            )}
          </div>
        </form>
      </div>

      {/* Quick Dispatch */}
      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-semibold">{t("templates.quickDispatch")}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <label className="block space-y-1 text-sm">
            <span className="font-medium">{t("templates.triggerKey")}</span>
            <select
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700 dark:bg-slate-900"
              value={selectedTemplateId}
              onChange={(e) => setSelectedTemplateId(e.target.value)}
            >
              <option value="">—</option>
              {templates.map((tmpl) => (
                <option key={tmpl.id} value={tmpl.id}>
                  {tmpl.triggerKey}
                </option>
              ))}
            </select>
          </label>
          <div className="space-y-1 text-sm">
            <span className="font-medium">{t("templates.channels")}</span>
            <div className="flex gap-3 pt-2">
              {(["email", "whatsapp"] as const).map((ch) => (
                <label key={ch} className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={channels.includes(ch)}
                    onChange={() => toggleChannel(ch)}
                  />
                  <span className="capitalize">{ch}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="text-sm">
          <p className="mb-1 font-medium">{t("templates.selectClients")}</p>
          <div className="flex flex-wrap gap-2">
            {clients.map((c) => (
              <label
                key={c.id}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 px-2.5 py-1 text-xs dark:border-slate-700"
              >
                <input
                  type="checkbox"
                  checked={selectedClientIds.includes(c.id)}
                  onChange={() => toggleClient(c.id)}
                />
                {c.name}
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handlePreview()}
            className="rounded-xl border border-slate-300 px-3.5 py-2 text-sm hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            {t("templates.preview")}
          </button>
          <button
            type="button"
            onClick={() => void handleDispatch()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            <Send className="h-4 w-4" />
            {t("templates.dispatchNow")}
          </button>
        </div>

        {preview && (
          <div className="rounded-xl bg-slate-100 p-3 text-sm dark:bg-slate-800">
            <p className="font-semibold">{preview.subject}</p>
            <p className="mt-1 whitespace-pre-wrap">{preview.body}</p>
          </div>
        )}
      </div>

      {/* History */}
      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-semibold">{t("templates.history")}</h2>
        {dispatches.length === 0 ? (
          <p className="text-sm text-slate-500">{t("common.empty")}</p>
        ) : (
          <ul className="divide-y divide-slate-200 text-sm dark:divide-slate-800">
            {dispatches.slice(0, 20).map((d) => (
              <li key={d.id} className="flex items-center justify-between py-2">
                <span>
                  <strong className="uppercase">{d.channel}</strong> · {d.recipient} — {d.subject}
                </span>
                <span className="text-xs font-medium">{d.status}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteId)}
        title={t("confirm.deleteTemplateTitle")}
        message={t("confirm.deleteTemplateMessage")}
        confirmLabel={t("common.delete")}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteId(null)}
      />
    </div>
  );
}
