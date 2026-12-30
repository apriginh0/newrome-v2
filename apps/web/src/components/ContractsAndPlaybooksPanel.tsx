import { useCallback, useEffect, useState } from "react";
import { Download, FileSignature, ListChecks, Plus, RotateCcw, Trash2, Upload } from "lucide-react";
import { useTranslation } from "react-i18next";
import type {
  ContractTemplate,
  IntakePlaybook,
  IntakeQuestion,
  IntakeQuestionPhase,
} from "@newrome/shared";
import { EmptyState } from "./EmptyState";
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
    reader.onerror = () => reject(new Error("Falha ao ler arquivo"));
    reader.readAsDataURL(file);
  });
}

export function ContractsLibraryTab({ api }: { api: ApiClient }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [contracts, setContracts] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [title, setTitle] = useState("");
  const [area, setArea] = useState("Previdenciário");
  const [summary, setSummary] = useState("");
  const [textContent, setTextContent] = useState("");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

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

  const handleDelete = async (id: string) => {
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
              onSaveSummary={handleSaveSummary}
              onDelete={handleDelete}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ContractCard({
  contract,
  api,
  onSaveSummary,
  onDelete,
}: {
  contract: ContractTemplate;
  api: ApiClient;
  onSaveSummary: (ct: ContractTemplate, summary: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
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
          <button
            type="button"
            aria-label={t("common.delete")}
            onClick={() => void onDelete(contract.id)}
            className="rounded-lg p-1.5 text-slate-400 hover:text-rose-600"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </div>

      <label className="block space-y-1 text-xs">
        <span className="font-medium text-slate-600 dark:text-slate-300">
          {t("intake.plainSummaryLabel")}
        </span>
        <textarea
          rows={3}
          className="w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2 text-xs dark:border-slate-700"
          value={draftSummary}
          onChange={(e) => setDraftSummary(e.target.value)}
        />
      </label>

      {dirty && (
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

export function IntakePlaybooksTab({ api }: { api: ApiClient }) {
  const { t } = useTranslation();
  const toast = useToast();
  const [playbooks, setPlaybooks] = useState<IntakePlaybook[]>([]);
  const [contracts, setContracts] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [newQuestionByPb, setNewQuestionByPb] = useState<Record<string, string>>({});
  const [newPhaseByPb, setNewPhaseByPb] = useState<Record<string, IntakeQuestionPhase>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pbs, cts] = await Promise.all([api.listIntakePlaybooks(), api.listContracts()]);
      setPlaybooks(pbs);
      setContracts(cts);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [api, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleToggleQuestion = async (pb: IntakePlaybook, questionId: string) => {
    const nextQuestions = pb.questions.map((q) =>
      q.id === questionId ? { ...q, enabled: !q.enabled } : q,
    );
    try {
      await api.updateIntakePlaybook(pb.id, { questions: nextQuestions });
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleAddQuestion = async (pb: IntakePlaybook) => {
    const prompt = (newQuestionByPb[pb.id] ?? "").trim();
    if (!prompt) return;
    const phase = newPhaseByPb[pb.id] ?? "triage";
    const nextQ: IntakeQuestion = {
      id: `custom_${Date.now()}`,
      phase,
      prompt,
      enabled: true,
      isCustom: true,
      order: pb.questions.length + 1,
    };
    try {
      await api.updateIntakePlaybook(pb.id, { questions: [...pb.questions, nextQ] });
      setNewQuestionByPb((prev) => ({ ...prev, [pb.id]: "" }));
      toast.success(t("intake.questionAddedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleLinkContract = async (pb: IntakePlaybook, contractTemplateId: string) => {
    try {
      await api.updateIntakePlaybook(pb.id, {
        contractTemplateId: contractTemplateId || null,
      });
      toast.success(t("intake.playbookUpdatedToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  const handleResetDefaults = async () => {
    try {
      await api.resetIntakePlaybooksDefaults();
      toast.success(t("intake.defaultsRestoredToast"));
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
    }
  };

  if (loading) return <p className="text-sm text-slate-500">{t("common.loading")}</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-200 bg-brand-50/50 p-4 text-xs dark:border-brand-900/50 dark:bg-brand-950/20">
        <div className="flex items-start gap-2">
          <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <p className="text-slate-700 dark:text-slate-300">{t("intake.playbooksIntro")}</p>
        </div>
        <button
          type="button"
          onClick={() => void handleResetDefaults()}
          className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          {t("intake.restoreDefaultsBtn")}
        </button>
      </div>

      {playbooks.map((pb) => (
        <section
          key={pb.id}
          className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold">{pb.name}</h3>
              {pb.description && <p className="text-xs text-slate-500">{pb.description}</p>}
            </div>
            <label className="flex items-center gap-2 text-xs">
              <span className="font-medium text-slate-600 dark:text-slate-300">
                {t("intake.linkedContractLabel")}:
              </span>
              <select
                className="rounded-xl border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
                value={pb.contractTemplateId ?? ""}
                onChange={(e) => void handleLinkContract(pb, e.target.value)}
              >
                <option value="">{t("intake.noContractLinked")}</option>
                {contracts.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            {pb.questions.map((q) => (
              <label
                key={q.id}
                className={`flex items-start gap-2.5 rounded-xl border px-3 py-2 text-xs ${
                  q.enabled
                    ? "border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-950/40"
                    : "border-slate-200/60 bg-slate-100/50 text-slate-400 line-through dark:border-slate-800/60 dark:bg-slate-900/40"
                }`}
              >
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={q.enabled}
                  onChange={() => void handleToggleQuestion(pb, q.id)}
                />
                <span className="rounded-md bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {t(`intake.phases.${q.phase}`)}
                </span>
                <span className="flex-1">{q.prompt}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <select
              className="rounded-xl border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
              value={newPhaseByPb[pb.id] ?? "triage"}
              onChange={(e) =>
                setNewPhaseByPb((prev) => ({
                  ...prev,
                  [pb.id]: e.target.value as IntakeQuestionPhase,
                }))
              }
            >
              <option value="opening">{t("intake.phases.opening")}</option>
              <option value="triage">{t("intake.phases.triage")}</option>
              <option value="qualification">{t("intake.phases.qualification")}</option>
            </select>
            <input
              placeholder={t("intake.addQuestionPlaceholder")}
              className="flex-1 rounded-xl border border-slate-300 bg-transparent px-3 py-1.5 text-xs dark:border-slate-700"
              value={newQuestionByPb[pb.id] ?? ""}
              onChange={(e) => setNewQuestionByPb((prev) => ({ ...prev, [pb.id]: e.target.value }))}
            />
            <button
              type="button"
              onClick={() => void handleAddQuestion(pb)}
              className="inline-flex items-center gap-1 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("intake.addQuestionBtn")}
            </button>
          </div>
        </section>
      ))}
    </div>
  );
}
