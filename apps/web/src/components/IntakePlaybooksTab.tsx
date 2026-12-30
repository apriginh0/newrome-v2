import { useCallback, useEffect, useState } from "react";
import { ListChecks, Lock, Plus, RotateCcw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  hasPermissionLevel,
  type ContractTemplate,
  type IntakePlaybook,
  type IntakeQuestion,
  type IntakeQuestionPhase,
  type TeamUser,
} from "@newrome/shared";
import { useToast } from "./ToastProvider";
import type { ApiClient } from "../lib/api";

export function IntakePlaybooksTab({
  api,
  currentUser,
}: {
  api: ApiClient;
  currentUser?: TeamUser | null;
}) {
  const { t } = useTranslation();
  const toast = useToast();
  const [playbooks, setPlaybooks] = useState<IntakePlaybook[]>([]);
  const [contracts, setContracts] = useState<ContractTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [newQuestionByPb, setNewQuestionByPb] = useState<Record<string, string>>({});
  const [newPhaseByPb, setNewPhaseByPb] = useState<Record<string, IntakeQuestionPhase>>({});

  const canManage = !currentUser || hasPermissionLevel(currentUser.permissionLevel, "level_3");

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
    if (!canManage) return;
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
    if (!canManage) return;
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
    if (!canManage) return;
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
    if (!canManage) return;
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
      {!canManage && (
        <div className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-300">
          <Lock className="h-4 w-4 shrink-0 text-slate-400" />
          <span>{t("intake.readOnlyNotice")}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-brand-200 bg-brand-50/50 p-4 text-xs dark:border-brand-900/50 dark:bg-brand-950/20">
        <div className="flex items-start gap-2">
          <ListChecks className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" />
          <p className="text-slate-700 dark:text-slate-300">{t("intake.playbooksIntro")}</p>
        </div>
        {canManage && (
          <button
            type="button"
            onClick={() => void handleResetDefaults()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-1.5 font-semibold hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("intake.restoreDefaultsBtn")}
          </button>
        )}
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
                disabled={!canManage}
                className="rounded-xl border border-slate-300 bg-transparent px-2.5 py-1.5 text-xs disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900"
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
                  disabled={!canManage}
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

          {canManage && (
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
                onChange={(e) =>
                  setNewQuestionByPb((prev) => ({ ...prev, [pb.id]: e.target.value }))
                }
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
          )}
        </section>
      ))}
    </div>
  );
}
