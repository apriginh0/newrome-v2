import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Download,
  FileCheck2,
  FolderOpen,
  Hand,
  Paperclip,
  Plus,
  Send,
  Trash2,
  Upload,
} from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  hasPermissionLevel,
  type ClientChecklistItem,
  type ClientFile,
  type ClientFolderSummary,
  type TeamUser,
} from "@newrome/shared";
import { ConfirmModal } from "./ConfirmModal";
import { useToast } from "./ToastProvider";
import type { ApiClient } from "../lib/api";

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Falha ao ler o arquivo"));
    reader.readAsDataURL(file);
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ClientFilesChecklistPanel({
  api,
  ownerType,
  ownerId,
  ownerName,
  currentUser,
  onFolderChanged,
}: {
  api: ApiClient;
  ownerType: "client" | "lead";
  ownerId: string;
  ownerName: string;
  currentUser?: TeamUser | null;
  onFolderChanged?: (summary: ClientFolderSummary) => void;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [summary, setSummary] = useState<ClientFolderSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [newItemLabel, setNewItemLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [deleteFileTarget, setDeleteFileTarget] = useState<ClientFile | null>(null);
  const [deleteChecklistTarget, setDeleteChecklistTarget] = useState<ClientChecklistItem | null>(
    null,
  );

  const canRequestDocs = !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_2");
  const canDelete = !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_3");

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const data = await api.getOwnerFolder(ownerType, ownerId);
      setSummary(data);
      onFolderChanged?.(data);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : t("common.loadError"));
    } finally {
      setLoading(false);
    }
  }, [api, ownerType, ownerId, onFolderChanged, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAddChecklistItem = async () => {
    const label = newItemLabel.trim();
    if (!label || busy) return;
    setBusy(true);
    try {
      await api.addChecklistItem(ownerType, ownerId, { label, isEssential: false });
      setNewItemLabel("");
      toast.success(t("intake.checklistAddedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleInPerson = async (item: ClientChecklistItem) => {
    if (busy) return;
    setBusy(true);
    try {
      const isDone = item.status === "received" || item.status === "in_person";
      await api.updateChecklistItem(item.id, {
        status: isDone ? "pending" : "in_person",
        receivedOrigin: isDone ? null : "in_person",
      });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFile = async (
    file: File,
    options?: { checklistItemId?: string; category?: string },
  ) => {
    if (busy) return;
    if (file.size > 10 * 1024 * 1024) {
      toast.error(t("intake.fileTooLarge"));
      return;
    }
    setBusy(true);
    try {
      const contentBase64 = await fileToBase64(file);
      await api.uploadOwnerFile(ownerType, ownerId, {
        filename: file.name,
        mimeType: file.type || undefined,
        contentBase64,
        category: options?.category ?? "Documento Recebido",
        origin: "upload",
        checklistItemId: options?.checklistItemId ?? null,
      });
      toast.success(t("intake.fileUploadedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteChecklistItem = async () => {
    if (!deleteChecklistTarget || busy) return;
    const id = deleteChecklistTarget.id;
    setDeleteChecklistTarget(null);
    setBusy(true);
    try {
      await api.deleteChecklistItem(id);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDeleteFile = async () => {
    if (!deleteFileTarget || busy) return;
    const id = deleteFileTarget.id;
    setDeleteFileTarget(null);
    setBusy(true);
    try {
      await api.deleteClientFile(id);
      toast.info(t("intake.fileDeletedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRequestPending = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await api.requestPendingDocs(ownerType, ownerId);
      toast.success(t("intake.pendingRequestedToast", { count: res.pendingLabels.length }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <p className="py-3 text-xs text-slate-500">{t("common.loading")}</p>;
  }
  if (loadError) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200">
        <span>{loadError}</span>
        <button
          type="button"
          onClick={() => void load()}
          className="rounded-lg bg-rose-600 px-2 py-1 font-semibold text-white"
        >
          {t("common.retry")}
        </button>
      </div>
    );
  }
  if (!summary) return null;

  return (
    <div className="space-y-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-slate-950/40">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FolderOpen className="h-4 w-4 text-brand-600 dark:text-brand-400" />
          <div>
            <h3 className="text-sm font-semibold">
              {t("intake.folderTitle", { name: ownerName })}
            </h3>
            <p className="text-[11px] text-slate-500">
              {t("intake.checklistProgress", {
                received: summary.receivedChecklist,
                total: summary.totalChecklist,
              })}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canRequestDocs && summary.pendingChecklist > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleRequestPending()}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {t("intake.requestPendingBtn", { count: summary.pendingChecklist })}
            </button>
          )}
          <label className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-slate-800">
            <Upload className="h-3.5 w-3.5" />
            {t("intake.uploadFileBtn")}
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.txt"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadFile(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>

      {/* Essential + Custom Extensible Checklist */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t("intake.checklistHeading")}
        </div>
        <div className="space-y-1.5">
          {summary.checklist.map((item) => {
            const done = item.status === "received" || item.status === "in_person";
            return (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  {done ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  ) : (
                    <Clock className="h-4 w-4 text-amber-500" />
                  )}
                  <span
                    className={
                      done ? "font-medium text-emerald-800 dark:text-emerald-300" : "font-medium"
                    }
                  >
                    {item.label}
                  </span>
                  {item.isEssential ? (
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      {t("intake.essentialTag")}
                    </span>
                  ) : (
                    <span className="rounded-md bg-brand-50 px-1.5 py-0.5 text-[10px] text-brand-700 dark:bg-brand-950/60 dark:text-brand-300">
                      {t("intake.customTag")}
                    </span>
                  )}
                  {item.status === "in_person" && (
                    <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                      {t("intake.inPersonBadge")}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                    <Paperclip className="h-3 w-3" />
                    {t("intake.attachBtn")}
                    <input
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.txt"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          void handleUploadFile(f, {
                            checklistItemId: item.id,
                            category: item.label,
                          });
                        }
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggleInPerson(item)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2 py-1 text-[11px] hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
                  >
                    <Hand className="h-3 w-3" />
                    {done ? t("intake.markPendingBtn") : t("intake.markInPersonBtn")}
                  </button>
                  {canDelete && !item.isEssential && (
                    <button
                      type="button"
                      aria-label={t("common.delete")}
                      onClick={() => setDeleteChecklistTarget(item)}
                      className="rounded-lg p-1 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Add custom document to request/track */}
        <div className="flex gap-2 pt-1">
          <input
            type="text"
            placeholder={t("intake.addCustomDocPlaceholder")}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            value={newItemLabel}
            onChange={(e) => setNewItemLabel(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleAddChecklistItem();
              }
            }}
          />
          <button
            type="button"
            disabled={busy || !newItemLabel.trim()}
            onClick={() => void handleAddChecklistItem()}
            className="inline-flex items-center gap-1 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("intake.addCustomDocBtn")}
          </button>
        </div>
      </div>

      {/* Stored Files in Client Folder */}
      <div className="space-y-1.5">
        <div className="text-xs font-semibold text-slate-600 dark:text-slate-300">
          {t("intake.storedFilesHeading", { count: summary.files.length })}
        </div>
        {summary.files.length === 0 ? (
          <p className="text-xs text-slate-500">{t("intake.storedFilesEmpty")}</p>
        ) : (
          <div className="space-y-1.5">
            {summary.files.map((f: ClientFile) => (
              <div
                key={f.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center gap-2">
                  <FileCheck2 className="h-4 w-4 text-brand-600" />
                  <div>
                    <p className="font-medium">{f.filename}</p>
                    <p className="text-[11px] text-slate-500">
                      {f.category} · {t(`intake.origins.${f.origin}`)} · {formatBytes(f.sizeBytes)}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={t("intake.downloadBtn")}
                    onClick={() => void api.downloadVaultFile(f.id, f.filename)}
                    className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  {canDelete && (
                    <button
                      type="button"
                      aria-label={t("common.delete")}
                      onClick={() => setDeleteFileTarget(f)}
                      className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
        <p className="truncate font-mono text-[10px] text-slate-400" title={summary.folderPath}>
          {t("intake.folderPathLabel")}: {summary.folderPath}
        </p>
      </div>

      <ConfirmModal
        open={deleteFileTarget !== null}
        title={t("intake.deleteFileConfirmTitle")}
        message={t("intake.deleteFileConfirmMessage", {
          filename: deleteFileTarget?.filename ?? "",
        })}
        confirmLabel={t("common.delete")}
        variant="danger"
        onConfirm={() => void handleConfirmDeleteFile()}
        onCancel={() => setDeleteFileTarget(null)}
      />

      <ConfirmModal
        open={deleteChecklistTarget !== null}
        title={t("intake.deleteChecklistConfirmTitle")}
        message={t("intake.deleteChecklistConfirmMessage", {
          label: deleteChecklistTarget?.label ?? "",
        })}
        confirmLabel={t("common.delete")}
        variant="danger"
        onConfirm={() => void handleConfirmDeleteChecklistItem()}
        onCancel={() => setDeleteChecklistTarget(null)}
      />
    </div>
  );
}
