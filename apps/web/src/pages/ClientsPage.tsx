import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Download, FileDown, FolderOpen, Pencil, Trash2, Upload, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { hasPermissionLevel, type Client, type TeamUser } from "@newrome/shared";
import { ClientFilesChecklistPanel } from "../components/ClientFilesChecklistPanel";
import { ConfirmModal } from "../components/ConfirmModal";
import { EmptyState } from "../components/EmptyState";
import { useToast } from "../components/ToastProvider";
import type { ApiClient } from "../lib/api";

export function ClientsPage({
  api,
  currentUser,
}: {
  api: ApiClient;
  currentUser?: TeamUser | null;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const canEditClients = !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_2");
  const canAdminClients =
    !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_4");
  const [clients, setClients] = useState<Client[]>([]);
  const [search, setSearch] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [folderClientId, setFolderClientId] = useState<string | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [purgeHistory, setPurgeHistory] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      setClients(await api.listClients(search || undefined));
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("common.loadError"));
    }
  }, [api, search, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const resetForm = () => {
    setEditingId(null);
    setName("");
    setEmail("");
    setWhatsapp("");
    setNotes("");
    setError(null);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload = {
        name,
        email: email || "",
        whatsapp: whatsapp || undefined,
        notes: notes || undefined,
      };
      if (editingId) {
        await api.updateClient(editingId, payload);
      } else {
        await api.createClient(payload);
      }
      resetForm();
      await load();
      toast.success(t("clients.savedToast"));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setError(msg);
      toast.error(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteId) return;
    const id = deleteId;
    const shouldPurge = purgeHistory;
    setDeleteId(null);
    setPurgeHistory(false);
    try {
      const res = await api.deleteClient(id, shouldPurge);
      if (editingId === id) resetForm();
      await load();
      if (shouldPurge) {
        toast.info(
          t("clients.purgedToast", {
            conversations: res.purgedConversations ?? 0,
            cases: res.purgedCases ?? 0,
            documents: res.purgedDocuments ?? 0,
            leads: res.purgedLeads ?? 0,
          }),
        );
      } else {
        toast.info(t("clients.deletedToast"));
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportDossier = async (client: Client) => {
    try {
      const dossier = await api.exportClientDossier(client.id);
      const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      const slug =
        client.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 32) || client.id;
      a.download = `newrome-lgpd-dossier-${slug}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success(t("clients.dossierExported"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = await api.exportClientsCsv();
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `newrome-clients-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleImportCsv = async (file: File) => {
    try {
      const text = await file.text();
      const res = await api.importClientsCsv(text);
      await load();
      toast.success(
        t("clients.csvImportedToast", { imported: res.imported, skipped: res.skipped }),
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-bold tracking-tight">{t("clients.title")}</h1>
        <div className="flex flex-wrap items-center gap-2">
          <input
            className="rounded-xl border border-slate-300 bg-white px-3.5 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-900"
            placeholder={t("common.search")}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {canAdminClients && (
            <>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                {t("clients.importCsv")}
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImportCsv(file);
                    e.target.value = "";
                  }}
                />
              </label>
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                {t("clients.exportCsv")}
              </button>
            </>
          )}
        </div>
      </div>

      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
          >
            {t("common.retry")}
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-2 lg:col-span-2">
          {clients.length === 0 ? (
            <EmptyState
              icon={Users}
              title={t("common.empty")}
              description={t("clients.emptyDescription")}
            />
          ) : (
            clients.map((c) => (
              <div key={c.id} className="space-y-2">
                <div className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                  <div>
                    <p className="font-semibold">{c.name}</p>
                    <p className="text-xs text-slate-500">
                      {[c.email, c.whatsapp ? `+${c.whatsapp}` : null].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setFolderClientId((cur) => (cur === c.id ? null : c.id))}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                        folderClientId === c.id
                          ? "bg-brand-600 text-white"
                          : "border border-slate-300 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      }`}
                    >
                      <FolderOpen className="h-3.5 w-3.5" />
                      {t("intake.clientFolderBtn")}
                    </button>
                    {canAdminClients && (
                      <button
                        type="button"
                        title={t("clients.exportDossier")}
                        aria-label={t("clients.exportDossier")}
                        onClick={() => void handleExportDossier(c)}
                        className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <FileDown className="h-4 w-4" />
                      </button>
                    )}
                    {canEditClients && (
                      <button
                        type="button"
                        aria-label={t("common.edit")}
                        onClick={() => {
                          setEditingId(c.id);
                          setName(c.name);
                          setEmail(c.email ?? "");
                          setWhatsapp(c.whatsapp ? `+${c.whatsapp}` : "");
                          setNotes(c.notes ?? "");
                        }}
                        className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    )}
                    {canAdminClients && (
                      <button
                        type="button"
                        aria-label={t("common.delete")}
                        onClick={() => {
                          setPurgeHistory(false);
                          setDeleteId(c.id);
                        }}
                        className="rounded-lg p-2 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
                {folderClientId === c.id && (
                  <ClientFilesChecklistPanel
                    api={api}
                    ownerType="client"
                    ownerId={c.id}
                    ownerName={c.name}
                    currentUser={currentUser}
                  />
                )}
              </div>
            ))
          )}
        </div>

        <form
          onSubmit={handleSubmit}
          className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
        >
          <h2 className="font-semibold">
            {editingId ? t("clients.editClient") : t("clients.newClient")}
          </h2>
          <label className="block space-y-1 text-sm">
            <span>{t("clients.name")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("clients.email")}</span>
            <input
              type="email"
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("clients.whatsapp")}</span>
            <input
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t("clients.notes")}</span>
            <textarea
              className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </label>
          {error && <p className="text-xs text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={saving}
              className="flex-1 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {t("common.save")}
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

      <ConfirmModal
        open={Boolean(deleteId)}
        title={t("confirm.deleteClientTitle")}
        message={t("confirm.deleteClientMessage")}
        confirmLabel={t("common.delete")}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => {
          setDeleteId(null);
          setPurgeHistory(false);
        }}
      >
        <label className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-200">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={purgeHistory}
            onChange={(e) => setPurgeHistory(e.target.checked)}
          />
          <span>{t("clients.purgeHistoryOption")}</span>
        </label>
      </ConfirmModal>
    </div>
  );
}
