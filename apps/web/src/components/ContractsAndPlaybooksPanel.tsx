import { useCallback, useEffect, useState } from "react";
import { Download, FileSignature, Lock, Plus, Trash2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import { hasPermissionLevel, type ContractTemplate, type TeamUser } from "@newrome/shared";
import { ConfirmModal } from "./ConfirmModal";
import { EmptyState } from "./EmptyState";
import { useToast } from "./ToastProvider";
import type { ApiClient } from "../lib/api";

export { IntakePlaybooksTab } from "./IntakePlaybooksTab";

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
    reader.readAsDataURL(file);
  });
}

export function ContractsLibraryTab({
  api,
  currentUser,
}: {
  api: ApiClient;
  currentUser?: TeamUser | null;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [contracts, setContracts] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ContractTemplate | null>(null);

  const [title, setTitle] = useState("");
  const [area, setArea] = useState("Previdenciário");
  const [summary, setSummary] = useState("");
  const [textContent, setTextContent] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const canManage = !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_3");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setContracts(await api.listContracts());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    if (!title.trim() || !area.trim() || saving) return;
    setSaving(true);
    try {
      let contentBase64: string | undefined;
      if (selectedFile) {
        contentBase64 = await fileToBase64(selectedFile);
      }
      await api.createContract({
        title: title.trim(),
        area: area.trim(),
        filename: selectedFile?.name ?? undefined,
        mimeType: selectedFile?.type || undefined,
        contentBase64,
        contentText: textContent.trim() || undefined,
        plainLanguageSummary: summary.trim() || undefined,
      });
      setTitle("");
      setSummary("");
      setTextContent("");
      setSelectedFile(null);
      toast.success(t("intake.contractSavedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSummary = async (ct: ContractTemplate, nextSummary: string) => {
    try {
      await api.updateContract(ct.id, { plainLanguageSummary: nextSummary });
      toast.success(t("intake.contractUpdatedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    const id = deleteTarget.id;
    setDeleteTarget(null);
    try {
      await api.deleteContract(id);
      toast.info(t("intake.contractDeletedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <div className="space-y-5">
      {!canManage ? (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
          <Lock className="h-4 w-4 shrink-0 text-slate-400" />
          <span>{t("intake.readOnlyNotice")}</span>
        </div>
      ) : (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-base font-semibold">{t("intake.newContractTitle")}</h2>
          <p className="text-xs text-slate-500">{t("intake.newContractHint")}</p>
          <div className="grid gap-3 md:grid-cols-2">
            <input
              placeholder={t("intake.contractTitlePlaceholder")}
              className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
            <input
              placeholder={t("intake.contractAreaPlaceholder")}
              className="rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-sm dark:border-slate-700"
              value={area}
              onChange={(e) => setArea(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
              <Upload className="h-3.5 w-3.5" />
              {selectedFile ? selectedFile.name : t("intake.selectContractFile")}
              <input
                type="file"
                accept=".pdf,.txt,.md,.docx"
                className="hidden"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <span className="text-xs text-slate-500">{t("intake.orPasteContractText")}</span>
          </div>
          <textarea
            rows={3}
            placeholder={t("intake.contractTextPlaceholder")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
            value={textContent}
            onChange={(e) => setTextContent(e.target.value)}
          />
          <textarea
            rows={3}
            placeholder={t("intake.plainSummaryPlaceholder")}
            className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
          />
          <button
            type="button"
            disabled={saving || !title.trim()}
            onClick={() => void handleCreate()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {t("intake.saveContractBtn")}
          </button>
        </section>
      )}

      {loading ? (
        <p className="text-sm text-slate-500">{t("common.loading")}</p>
      ) : contracts.length === 0 ? (
        <EmptyState
          icon={FileSignature}
          title={t("intake.contractsEmptyTitle")}
          description={t("intake.contractsEmptyDescription")}
        />
      ) : (
        <div className="space-y-3">
          {contracts.map((ct) => (
            <ContractCard
              key={ct.id}
              contract={ct}
              api={api}
              canManage={canManage}
              onSaveSummary={handleSaveSummary}
              onRequestDelete={setDeleteTarget}
            />
          ))}
        </div>
      )}

      <ConfirmModal
        open={deleteTarget !== null}
        title={t("intake.deleteContractConfirmTitle")}
        message={t("intake.deleteContractConfirmMessage", {
          title: deleteTarget?.title ?? "",
        })}
        confirmLabel={t("common.delete")}
        variant="danger"
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function ContractCard({
  contract,
  api,
  canManage,
  onSaveSummary,
  onRequestDelete,
}: {
  contract: ContractTemplate;
  api: ApiClient;
  canManage: boolean;
  onSaveSummary: (ct: ContractTemplate, summary: string) => Promise<void>;
  onRequestDelete: (ct: ContractTemplate) => void;
}) {
  const { t } = useTranslation();
  const [draftSummary, setDraftSummary] = useState(contract.plainLanguageSummary);
  const dirty = draftSummary !== contract.plainLanguageSummary;

  return (
    <article className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-semibold">{contract.title}</h3>
          <p className="text-xs text-slate-500">
            {contract.area}
            {contract.filename ? ` · ${contract.filename}` : ""}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {contract.hasOriginalFile && (
            <button
              type="button"
              onClick={() =>
                void api.downloadContractOriginal(
                  contract.id,
                  contract.filename || `${contract.id}.pdf`,
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              {t("intake.downloadOriginalBtn")}
            </button>
          )}
          {canManage && (
            <button
              type="button"
              aria-label={t("common.delete")}
              onClick={() => onRequestDelete(contract)}
              className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <label className="block space-y-1 text-xs">
        <span className="font-medium text-slate-600 dark:text-slate-300">
          {t("intake.plainSummaryLabel")}
        </span>
        <textarea
          rows={3}
          readOnly={!canManage}
          className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
          value={draftSummary}
          onChange={(e) => setDraftSummary(e.target.value)}
        />
      </label>

      {canManage && dirty && (
        <button
          type="button"
          onClick={() => void onSaveSummary(contract, draftSummary)}
          className="rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
        >
          {t("common.save")}
        </button>
      )}
    </article>
  );
}
